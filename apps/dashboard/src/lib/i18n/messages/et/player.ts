import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videopleier',
  play: 'Esita',
  pause: 'Peata',
  mute: 'Vaigista',
  unmute: 'Lülita heli sisse',
  volume: 'Helitugevus',
  disableSubtitles: 'Lülita subtiitrid välja',
  enableSubtitles: 'Lülita subtiitrid sisse',
  videoQuality: 'Video kvaliteet',
  quality: 'Kvaliteet',
  auto: 'Automaatne',
  speed: 'Esituskiirus',
  speedShort: 'Kiirus',
  normalSpeed: 'Tavaline',
  settings: 'Seaded',
  pictureInPicture: 'Pilt pildis',
  exitPictureInPicture: 'Välju pilt pildis režiimist',
  fullscreen: 'Täisekraan',
  exitFullscreen: 'Välju täisekraanilt',
  seek: 'Keri',
  seekValue: '{time} / {duration}',
  cannotLoad: 'Videot ei saa laadida',
  subtitles: 'Subtiitrid',
  replay: 'Esita uuesti',
  retry: 'Proovi uuesti',
  reconnecting: 'Taasühendamine…',
};

export default player;
