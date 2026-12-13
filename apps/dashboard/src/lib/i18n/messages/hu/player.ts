import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videólejátszó',
  play: 'Lejátszás',
  pause: 'Szünet',
  mute: 'Némítás',
  unmute: 'Némítás feloldása',
  volume: 'Hangerő',
  disableSubtitles: 'Feliratok kikapcsolása',
  enableSubtitles: 'Feliratok bekapcsolása',
  videoQuality: 'Videóminőség',
  quality: 'Minőség',
  auto: 'Automatikus',
  speed: 'Lejátszási sebesség',
  speedShort: 'Sebesség',
  normalSpeed: 'Normál',
  settings: 'Beállítások',
  pictureInPicture: 'Kép a képben',
  exitPictureInPicture: 'Kilépés a kép a képben módból',
  fullscreen: 'Teljes képernyő',
  exitFullscreen: 'Kilépés a teljes képernyőről',
  seek: 'Tekerés',
  seekValue: '{time} / {duration}',
  cannotLoad: 'A videó nem tölthető be',
  subtitles: 'Feliratok',
  replay: 'Újrajátszás',
  retry: 'Újra',
  reconnecting: 'Újracsatlakozás…',
};

export default player;
