/** Only http(s) addresses with a host: anything else would create an empty video for nothing. */
export function isImportableUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === 'http:' || url.protocol === 'https:') && !!url.hostname;
  } catch {
    return false;
  }
}

/** Watch pages of video sites are web pages, not media files. */
export function isVideoSitePage(value: string): boolean {
  try {
    const host = new URL(value.trim()).hostname.replace(/^www\./, '');
    return ['youtube.com', 'youtu.be', 'm.youtube.com', 'vimeo.com', 'dailymotion.com', 'tiktok.com', 'instagram.com', 'facebook.com']
      .some((site) => host === site || host.endsWith(`.${site}`));
  } catch {
    return false;
  }
}
