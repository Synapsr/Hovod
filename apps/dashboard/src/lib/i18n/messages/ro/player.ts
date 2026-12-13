import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Player video',
  play: 'Redă',
  pause: 'Pauză',
  mute: 'Dezactivează sunetul',
  unmute: 'Activează sunetul',
  volume: 'Volum',
  disableSubtitles: 'Dezactivează subtitrările',
  enableSubtitles: 'Activează subtitrările',
  videoQuality: 'Calitate video',
  quality: 'Calitate',
  auto: 'Automat',
  speed: 'Viteză de redare',
  speedShort: 'Viteză',
  normalSpeed: 'Normală',
  settings: 'Setări',
  pictureInPicture: 'Imagine în imagine',
  exitPictureInPicture: 'Ieșire din imagine în imagine',
  fullscreen: 'Ecran complet',
  exitFullscreen: 'Ieșire din ecran complet',
  seek: 'Derulează',
  seekValue: '{time} din {duration}',
  cannotLoad: 'Acest videoclip nu poate fi încărcat',
  subtitles: 'Subtitrări',
  replay: 'Redă din nou',
  retry: 'Reîncearcă',
  reconnecting: 'Se reconectează…',
};

export default player;
