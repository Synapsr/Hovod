import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Chapter, Transcript } from '../../lib/types.js';
import type { SaveState } from './SaveStatus.js';
import {
  chapterDraftCanSave,
  chapterDraftReducer,
  chapterDraftUnsaved,
  cleanCueInput,
  cleanCueText,
  draftsAfterSave,
  initChapterDraft,
  saveLanded,
  segmentState,
  type ChapterCopy,
  type LandedSave,
  type SegmentDraft,
  type SegmentState,
} from './text-tracks.js';
import { useReportDirty } from './unsaved.js';

/*
 * The draft and save state of the three editors of the video page, without
 * their markup. Each one tells the page's leave guard whether it holds unsaved
 * changes, measured against what the server will hold once a running save
 * lands: undoing an edit while it is being saved leaves a change to save.
 */

/** Where the edit stands, for the line next to the Save button. */
function statusOf(state: SaveState, unsaved: boolean): SaveState {
  if (state === 'saving' || state === 'error') return state;
  if (unsaved) return 'dirty';
  return state === 'saved' ? 'saved' : 'idle';
}

/* ─── Description ────────────────────────────────────────── */

/** A description save of this editor: the text it sent, and whether the API accepted it. */
interface DescriptionSave {
  text: string;
  landed: boolean;
}

/**
 * `stored` is the description as loaded; `send` stores a text (it rejects when
 * the save failed). A newer stored text replaces a draft without changes.
 */
export function useDescriptionDraft(stored: string, send: (text: string) => Promise<unknown>) {
  const [draft, setDraft] = useState(stored);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState<DescriptionSave | null>(null);
  const running = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const previous = useRef(stored);

  useEffect(() => {
    const before = previous.current;
    previous.current = stored;
    const changed = before !== stored;
    // Another tab or the settings dialog changed it: adopt it over a draft without changes.
    if (changed && !sending && draftRef.current === before) setDraft(stored);
    // The loaded text now includes this save (or something newer).
    if (sending?.landed && (changed || sending.text === stored)) setSending(null);
  }, [stored, sending]);

  /** What the server holds, or will hold once the running save lands. */
  const target = sending ? sending.text : stored;
  const unsaved = draft !== stored || (sending !== null && draft !== sending.text);
  // Not while a save runs; once it is accepted, against what it stored.
  const canSave = (sending === null || sending.landed) && draft !== target;

  const save = async () => {
    if (running.current || draft === target) return;
    running.current = true;
    const text = draft;
    setSending({ text, landed: false });
    setState('saving');
    setError(null);
    try {
      await send(text);
      setSending({ text, landed: true });
      setState('saved');
    } catch (err) {
      // Nothing was stored: the draft is compared with the stored text again.
      setSending(null);
      setState('error');
      setError(err);
    } finally {
      running.current = false;
    }
  };

  const edit = (text: string) => {
    setDraft(text);
    setState((s) => (s === 'saved' || s === 'error' ? 'idle' : s));
  };

  const discard = () => {
    setDraft(target);
    setState('idle');
  };

  useReportDirty('description', unsaved);

  return { draft, edit, save, discard, unsaved, canSave, saving: state === 'saving', status: statusOf(state, unsaved), error };
}

/* ─── Chapters ───────────────────────────────────────────── */

interface ChapterDraftOptions {
  chapters: Chapter[];
  /** Version of the stored copy `chapters` comes from. */
  version: string | null;
  /** Saves over the given version and resolves with the copy stored; rejects when it failed (the rows are kept). */
  onSave: (chapters: Chapter[], version: string | null) => Promise<ChapterCopy>;
}

/** The rows against the stored chapters (see `chapterDraftReducer`), and their save. */
export function useChapterDraft({ chapters, version, onSave }: ChapterDraftOptions) {
  const [draft, dispatch] = useReducer(chapterDraftReducer, { chapters, version }, initChapterDraft);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<unknown>(null);
  const running = useRef(false);

  useEffect(() => {
    dispatch({ type: 'loaded', copy: { chapters, version } });
  }, [chapters, version]);

  // A newer copy to choose against replaces the "save failed" message.
  useEffect(() => {
    if (draft.conflict) {
      setError(null);
      setState((s) => (s === 'error' ? 'idle' : s));
    }
  }, [draft.conflict]);

  const unsaved = chapterDraftUnsaved(draft);
  const canSave = chapterDraftCanSave(draft);

  /** Sends `next` (the rows, checked and sorted) over the copy the rows start from. */
  const save = async (next: Chapter[]) => {
    if (running.current || !canSave) return;
    running.current = true;
    setState('saving');
    setError(null);
    // The save's own copy may be loaded before or after it resolves: the
    // reducer knows it either way. Rows changed meanwhile stay to save.
    dispatch({ type: 'saveStarted', chapters: next });
    try {
      const saved = await onSave(next, draft.base.version);
      dispatch({ type: 'saved', copy: saved });
      setState('saved');
    } catch (err) {
      dispatch({ type: 'saveFailed' });
      setState('error');
      setError(err);
    } finally {
      running.current = false;
    }
  };

  /** Back to the latest stored copy. */
  const discard = () => {
    dispatch({ type: 'discard' });
    setState('idle');
  };

  /** A row was changed: an earlier "saved" or "failed" no longer describes it. */
  const touched = () => setState((s) => (s === 'saved' || s === 'error' ? 'idle' : s));

  useReportDirty('chapters', unsaved);

  return { draft, dispatch, save, discard, touched, setState, unsaved, canSave, saving: state === 'saving', status: statusOf(state, unsaved), error };
}

/* ─── Transcript ─────────────────────────────────────────── */

type Segment = Transcript['segments'][number];

interface TranscriptDraftOptions {
  transcript: Transcript;
  /** Version of the stored copy `transcript` comes from. */
  version: string | null;
  /** Saves over the given version and resolves with the version stored; rejects when it failed (the drafts are kept). */
  onSave: (next: Transcript, version: string | null) => Promise<{ version: string | null }>;
}

/**
 * Drafts keyed by segment and laid over whatever copy is loaded, so a newer
 * copy never wipes them and text typed while a save runs stays.
 */
export function useTranscriptDrafts({ transcript, version, onSave }: TranscriptDraftOptions) {
  const [drafts, setDrafts] = useState<Record<number, SegmentDraft>>({});
  /** Drafts a running save is sending: the stored text becoming them is that save landing. */
  const [sending, setSending] = useState<Record<number, SegmentDraft> | null>(null);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<unknown>(null);
  /** A save the API accepted, until its copy is the one loaded here. */
  const [landing, setLanding] = useState<LandedSave | null>(null);
  const running = useRef(false);

  // The save's copy is loaded: drafts it sent are done, and text typed while
  // it ran now starts from what it stored.
  useEffect(() => {
    if (!landing || !saveLanded(version, landing)) return;
    setDrafts((current) => draftsAfterSave(current, landing.sent));
    setSending(null);
    setLanding(null);
    running.current = false;
  }, [landing, version]);

  /** Each segment against the loaded copy (see `segmentState`). */
  const states = useMemo(() => {
    const out = new Map<number, SegmentState>();
    for (const seg of transcript.segments) {
      out.set(seg.id, segmentState(seg.text, drafts[seg.id], sending?.[seg.id]?.text));
    }
    return out;
  }, [drafts, sending, transcript]);
  const stateOf = (id: number) => states.get(id) ?? 'clean';

  let changed = 0;
  let conflicts = 0;
  for (const st of states.values()) {
    if (st === 'edited' || st === 'conflict') changed++;
    if (st === 'conflict') conflicts++;
  }
  const unsaved = changed > 0;
  const canSave = sending === null && changed > 0 && conflicts === 0;

  /** What a field shows: the draft, unless the stored text moved on under an untouched draft. */
  const valueOf = (seg: Segment) => {
    const d = drafts[seg.id];
    return d && stateOf(seg.id) !== 'stale' ? d.text : seg.text.trim();
  };

  const type = (seg: Segment, raw: string) => {
    const text = cleanCueInput(raw);
    setDrafts((prev) => {
      const current = prev[seg.id];
      // A draft starts over the stored text it was typed on; a stale one starts again.
      const base = current && segmentState(seg.text, current) !== 'stale' ? current.base : cleanCueText(seg.text);
      return { ...prev, [seg.id]: { text, base } };
    });
    setState((s) => (s === 'saved' || s === 'error' ? 'idle' : s));
  };

  /** Their text for this line: the draft goes. */
  const takeTheirs = (id: number) => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setState('idle');
  };

  /** Keep this line's draft over their text: saving replaces it, knowingly. */
  const keepMine = (seg: Segment) => {
    setDrafts((prev) => {
      const d = prev[seg.id];
      return d ? { ...prev, [seg.id]: { text: d.text, base: cleanCueText(seg.text) } } : prev;
    });
    setState('idle');
  };

  const discard = () => {
    setDrafts({});
    setState('idle');
  };

  const save = async () => {
    if (running.current || !canSave) return;
    running.current = true;
    const sent = drafts;
    setSending(sent);
    setState('saving');
    setError(null);
    const nextSegments = transcript.segments.map((s) => {
      if (stateOf(s.id) !== 'edited') return s;
      // Word timings belong to the old text: dropped for an edited segment.
      const next = { ...s, text: cleanCueText(sent[s.id].text) };
      delete next.words;
      return next;
    });
    const from = version;
    try {
      const saved = await onSave({ ...transcript, segments: nextSegments, text: nextSegments.map((s) => s.text.trim()).filter(Boolean).join(' ') }, from);
      // The copy on screen may still be the one this save replaced (it is
      // loaded a moment later): the sent drafts stay pending until it is.
      setLanding({ sent, from, saved: saved.version });
      setState('saved');
    } catch (err) {
      // Nothing was stored: the drafts are compared with the loaded copy again.
      setState('error');
      setError(err);
      setSending(null);
      running.current = false;
    }
  };

  useReportDirty('transcript', unsaved);

  return {
    stateOf, valueOf, type, takeTheirs, keepMine, discard, save,
    changed, conflicts, unsaved, canSave, saving: state === 'saving', state, error,
  };
}
