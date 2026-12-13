interface Segment {
  start: number;
  end: number;
  text: string;
}

function formatVttTime(seconds: number): string {
  // Rounded once to whole milliseconds, so 1.9996 gives 00:00:02.000 (not 01.1000).
  const totalMs = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 1000));
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return (
    h.toString().padStart(2, '0') + ':' +
    m.toString().padStart(2, '0') + ':' +
    s.toString().padStart(2, '0') + '.' +
    ms.toString().padStart(3, '0')
  );
}

/**
 * Cue text that cannot break the file's framing: line breaks normalised, no
 * blank line (it would end the cue), no `-->` (it would start a new one), no
 * control characters. Inner line breaks are kept as cue lines.
 */
export function sanitizeCueText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    // Control characters other than the line break become spaces.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029]/g, ' ')
    .replace(/-{2,}>/g, '->')
    .split('\n')
    .map((line) => line.replace(/ {2,}/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

/** Generate a WebVTT subtitle string from transcript segments */
export function generateVttFromSegments(segments: Segment[]): string {
  let vtt = 'WEBVTT\n\n';
  for (const seg of segments) {
    const text = sanitizeCueText(seg.text);
    if (!text) continue;
    const start = Math.max(0, seg.start);
    // A cue must end after it starts.
    const end = Math.max(seg.end, start + 0.001);
    vtt += `${formatVttTime(start)} --> ${formatVttTime(end)}\n${text}\n\n`;
  }
  return vtt;
}
