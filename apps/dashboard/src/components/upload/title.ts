/** The API refuses longer titles (`POST /v1/assets`). */
export const MAX_TITLE_LENGTH = 255;

/**
 * Shortens a title to what the API accepts, without cutting a character in
 * two (emoji and other astral characters count as two code units).
 */
export function clampTitle(title: string, max = MAX_TITLE_LENGTH): string {
  const trimmed = title.trim();
  if (trimmed.length <= max) return trimmed;
  let out = '';
  for (const char of trimmed) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return out.trim();
}

/** The title a file starts with: its name without the extension. */
export function titleFromFileName(name: string): string {
  return clampTitle(name.replace(/\.[^/.]+$/, '').trim() || name);
}

/**
 * The title an imported video starts with: the last part of the address,
 * decoded when it is valid percent-encoding (kept as written otherwise, so a
 * lone `%` never breaks the import), without its extension.
 */
export function titleFromUrl(value: string, fallback: string): string {
  let segment = '';
  try {
    segment = new URL(value.trim()).pathname.split('/').filter(Boolean).pop() ?? '';
  } catch {
    return clampTitle(fallback);
  }
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch { /* malformed escape: keep the raw segment */ }
  const title = clampTitle(decoded.replace(/\.[^/.]+$/, ''));
  return title || clampTitle(fallback);
}
