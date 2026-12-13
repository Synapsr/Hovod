import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoreproduktor',
  play: 'Reproduciraj',
  pause: 'Pauziraj',
  mute: 'Utišaj',
  unmute: 'Uključi zvuk',
  volume: 'Glasnoća',
  disableSubtitles: 'Isključi titlove',
  enableSubtitles: 'Uključi titlove',
  videoQuality: 'Kvaliteta videa',
  quality: 'Kvaliteta',
  auto: 'Automatski',
  speed: 'Brzina reprodukcije',
  speedShort: 'Brzina',
  normalSpeed: 'Normalna',
  settings: 'Postavke',
  pictureInPicture: 'Slika u slici',
  exitPictureInPicture: 'Izađi iz slike u slici',
  fullscreen: 'Puni zaslon',
  exitFullscreen: 'Izađi iz punog zaslona',
  seek: 'Premotaj',
  seekValue: '{time} od {duration}',
  cannotLoad: 'Ovaj videozapis nije moguće učitati',
  subtitles: 'Titlovi',
  replay: 'Ponovi reprodukciju',
  retry: 'Pokušaj ponovno',
  reconnecting: 'Ponovno povezivanje…',
};

export default player;
