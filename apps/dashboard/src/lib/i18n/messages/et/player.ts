import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videopleier',
  play: 'Esita',
  pause: 'Peata',
  mute: 'Vaigista',
  unmute: 'Lülita heli sisse',
  disableSubtitles: 'Lülita subtiitrid välja',
  enableSubtitles: 'Lülita subtiitrid sisse',
  videoQuality: 'Video kvaliteet',
  auto: 'Automaatne',
  fullscreen: 'Täisekraan',
  exitFullscreen: 'Välju täisekraanilt',
  seek: 'Keri',
  cannotLoad: 'Videot ei saa laadida',
  subtitles: 'Subtiitrid',
  replay: 'Esita uuesti',
  retry: 'Proovi uuesti',
  reconnecting: 'Taasühendamine…',
};

export default player;
