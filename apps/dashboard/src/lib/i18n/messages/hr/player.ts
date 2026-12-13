import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoreproduktor',
  play: 'Reproduciraj',
  pause: 'Pauziraj',
  mute: 'Utišaj',
  unmute: 'Uključi zvuk',
  disableSubtitles: 'Isključi titlove',
  enableSubtitles: 'Uključi titlove',
  videoQuality: 'Kvaliteta videa',
  auto: 'Automatski',
  fullscreen: 'Puni zaslon',
  exitFullscreen: 'Izađi iz punog zaslona',
  seek: 'Premotaj',
  cannotLoad: 'Ovaj videozapis nije moguće učitati',
  subtitles: 'Titlovi',
  replay: 'Ponovi reprodukciju',
  retry: 'Pokušaj ponovno',
  reconnecting: 'Ponovno povezivanje…',
};

export default player;
