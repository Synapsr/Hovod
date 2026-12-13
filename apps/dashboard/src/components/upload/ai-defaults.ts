import { useSettings } from '../../lib/settings-context.js';
import { useServerConfig } from '../../lib/server-config.js';
import type { AiOptions } from '../../lib/types.js';

/**
 * The AI options a new video starts with: the organization's defaults
 * (Settings → AI), limited to what the server can actually run. `null` when AI
 * is not configured on this server, so no options are sent at all.
 */
export function useDefaultAiOptions(): { options: AiOptions | null; loading: boolean; chaptersAvailable: boolean } {
  const { settings, loading: settingsLoading } = useSettings();
  const { config, isLoading: configLoading } = useServerConfig();
  const chaptersAvailable = !!config?.chaptersAvailable;
  if (!config?.aiAvailable) return { options: null, loading: configLoading, chaptersAvailable };
  const subtitles = settings.aiAutoTranscribe;
  const chapters = chaptersAvailable && settings.aiAutoChapter;
  return {
    options: { subtitles, chapters, transcription: subtitles || chapters },
    loading: settingsLoading || configLoading,
    chaptersAvailable,
  };
}
