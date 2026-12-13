import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Player video',
  play: 'Redă',
  pause: 'Pauză',
  mute: 'Dezactivează sunetul',
  unmute: 'Activează sunetul',
  disableSubtitles: 'Dezactivează subtitrările',
  enableSubtitles: 'Activează subtitrările',
  videoQuality: 'Calitate video',
  auto: 'Automat',
  fullscreen: 'Ecran complet',
  exitFullscreen: 'Ieșire din ecran complet',
  seek: 'Derulează',
  cannotLoad: 'Acest videoclip nu poate fi încărcat',
  subtitles: 'Subtitrări',
  replay: 'Redă din nou',
  retry: 'Reîncearcă',
  reconnecting: 'Se reconectează…',
};

export default player;
