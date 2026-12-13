import { writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import type { AnyMySqlColumn } from 'drizzle-orm/mysql-core';
import { aiJobs, unwrapDbError, AI_JOB_STATUS, AI_STEP_STATUS, S3_PATHS } from '@hovod/db';
import { isAiConfigured, isChapteringConfigured, createWhisper, createLlm } from './provider-factory.js';
import { extractAudio, AUDIO_CHUNK_SECONDS } from './audio-extract.js';
import { transcribeChunks } from './transcribe.js';
import { generateVtt } from './subtitles.js';
import type { DrizzleInstance } from '../types.js';

/**
 * `failed` when the step was still running, untouched otherwise — computed in
 * SQL so the three columns settle in the same statement that records the
 * failure, with no read-then-write window.
 */
function failIfRunning(column: AnyMySqlColumn) {
  return sql`CASE WHEN ${column} = ${AI_STEP_STATUS.PROCESSING} THEN ${AI_STEP_STATUS.FAILED} ELSE ${column} END`;
}

export interface AiProcessOptions {
  assetId: string;
  aiJobId: string;
  sourcePath: string;
  outputDir: string;
  durationSec: number;
  /** Absolute index of the source audio stream (null when the source has no audio) */
  audioStreamIndex?: number | null;
  db: DrizzleInstance;
  aiOptions?: { transcription?: boolean; subtitles?: boolean; chapters?: boolean };
}

type Track = typeof S3_PATHS.AI_TRANSCRIPT | typeof S3_PATHS.AI_SUBTITLES | typeof S3_PATHS.AI_CHAPTERS;

/**
 * Runs the full AI processing pipeline:
 * 1. Extract audio from video (FFmpeg)
 * 2. Transcribe audio (Whisper API)
 * 3. Generate subtitles (VTT from segments)
 * 4. Generate chapters (LLM from transcript)
 *
 * Each step updates its status independently. Failures are non-fatal —
 * the asset remains READY regardless of AI outcome.
 *
 * Returns only fully written tracks, including any completed before a later failure.
 */
export async function processAi(opts: AiProcessOptions): Promise<Track[]> {
  const { assetId, aiJobId, sourcePath, outputDir, durationSec, audioStreamIndex, db, aiOptions } = opts;

  if (!isAiConfigured() || aiOptions?.transcription === false) {
    await db.update(aiJobs).set({ status: AI_JOB_STATUS.SKIPPED }).where(eq(aiJobs.id, aiJobId));
    return [];
  }

  if (audioStreamIndex === null) {
    console.log('[ai] Source has no audio stream, skipping transcription');
    await db.update(aiJobs).set({ status: AI_JOB_STATUS.SKIPPED, errorMessage: 'Source has no audio stream' }).where(eq(aiJobs.id, aiJobId));
    return [];
  }

  await mkdir(path.join(outputDir, S3_PATHS.AI_DIR), { recursive: true });
  const tracks: Track[] = [];
  const saveTrack = async (track: Track, content: string) => {
    await writeFile(path.join(outputDir, track), content, 'utf-8');
    tracks.push(track);
  };
  let audioDir: string | undefined;

  const s3Prefix = `${S3_PATHS.PLAYBACK_PREFIX}/${assetId}`;

  try {
    await db.update(aiJobs).set({ status: AI_JOB_STATUS.PROCESSING }).where(eq(aiJobs.id, aiJobId));

    /* Step 1: Extract audio (chunked to stay under the Whisper upload limit) */
    console.log('[ai] Extracting audio...');
    // Keep temporary audio outside both hls/ and ai/ publication directories.
    audioDir = await mkdtemp(path.join(outputDir, 'audio-'));
    const audioChunks = await extractAudio(sourcePath, audioDir, { durationSec, audioStreamIndex });

    /* Step 2: Transcribe */
    console.log(`[ai] Transcribing (${audioChunks.length} chunk${audioChunks.length === 1 ? '' : 's'})...`);
    await db.update(aiJobs).set({ transcriptionStatus: AI_STEP_STATUS.PROCESSING }).where(eq(aiJobs.id, aiJobId));

    const whisper = createWhisper();
    const transcript = await transcribeChunks(whisper, audioChunks, AUDIO_CHUNK_SECONDS);

    const transcriptJson = JSON.stringify(transcript, null, 2);
    await saveTrack(S3_PATHS.AI_TRANSCRIPT, transcriptJson);

    await db.update(aiJobs).set({
      transcriptionStatus: AI_STEP_STATUS.COMPLETED,
      transcriptPath: `${s3Prefix}/${S3_PATHS.AI_TRANSCRIPT}`,
      language: transcript.language,
    }).where(eq(aiJobs.id, aiJobId));

    /* Step 3: Generate subtitles VTT */
    if (aiOptions?.subtitles !== false) {
      console.log('[ai] Generating subtitles...');
      await db.update(aiJobs).set({ subtitlesStatus: AI_STEP_STATUS.PROCESSING }).where(eq(aiJobs.id, aiJobId));

      const vtt = generateVtt(transcript);
      await saveTrack(S3_PATHS.AI_SUBTITLES, vtt);

      await db.update(aiJobs).set({
        subtitlesStatus: AI_STEP_STATUS.COMPLETED,
        subtitlesPath: `${s3Prefix}/${S3_PATHS.AI_SUBTITLES}`,
      }).where(eq(aiJobs.id, aiJobId));
    } else {
      await db.update(aiJobs).set({ subtitlesStatus: AI_STEP_STATUS.SKIPPED }).where(eq(aiJobs.id, aiJobId));
    }

    /* Step 4: Generate chapters (if LLM configured and not disabled) */
    if (isChapteringConfigured() && aiOptions?.chapters !== false) {
      console.log('[ai] Generating chapters...');
      await db.update(aiJobs).set({ chaptersStatus: AI_STEP_STATUS.PROCESSING }).where(eq(aiJobs.id, aiJobId));

      const llm = createLlm();
      const chapters = await llm.generateChapters(transcript.text, durationSec);
      const chaptersJson = JSON.stringify({ chapters }, null, 2);
      await saveTrack(S3_PATHS.AI_CHAPTERS, chaptersJson);

      await db.update(aiJobs).set({
        chaptersStatus: AI_STEP_STATUS.COMPLETED,
        chaptersPath: `${s3Prefix}/${S3_PATHS.AI_CHAPTERS}`,
      }).where(eq(aiJobs.id, aiJobId));
    } else {
      await db.update(aiJobs).set({ chaptersStatus: AI_STEP_STATUS.SKIPPED }).where(eq(aiJobs.id, aiJobId));
    }

    /* Done */
    await db.update(aiJobs).set({ status: AI_JOB_STATUS.COMPLETED }).where(eq(aiJobs.id, aiJobId));
    console.log(`[ai] Completed for asset ${assetId}`);
  } catch (error) {
    const message = error instanceof Error ? unwrapDbError(error).message : 'Unknown AI error';
    console.error(`[ai] Failed for asset ${assetId}:`, message);
    await db.update(aiJobs).set({
      status: AI_JOB_STATUS.FAILED,
      errorMessage: message.slice(0, 1024),
      // The step that was in flight died with the job. Leaving it at
      // `processing` is what makes the dashboard spin forever on a video whose
      // AI run failed minutes ago — the row is the only thing the UI reads.
      // Steps that already finished (or were skipped) keep their outcome.
      transcriptionStatus: failIfRunning(aiJobs.transcriptionStatus),
      subtitlesStatus: failIfRunning(aiJobs.subtitlesStatus),
      chaptersStatus: failIfRunning(aiJobs.chaptersStatus),
    }).where(eq(aiJobs.id, aiJobId)).catch(() => {});
  } finally {
    if (audioDir) {
      await rm(audioDir, { recursive: true, force: true }).catch((err) => {
        console.warn(`[worker] Failed to remove audio chunks for ${assetId}: ${err.message}`);
      });
    }
  }
  return tracks;
}
