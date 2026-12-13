import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videólejátszó',
  play: 'Lejátszás',
  pause: 'Szünet',
  mute: 'Némítás',
  unmute: 'Némítás feloldása',
  disableSubtitles: 'Feliratok kikapcsolása',
  enableSubtitles: 'Feliratok bekapcsolása',
  videoQuality: 'Videóminőség',
  auto: 'Automatikus',
  fullscreen: 'Teljes képernyő',
  exitFullscreen: 'Kilépés a teljes képernyőről',
  seek: 'Tekerés',
  cannotLoad: 'A videó nem tölthető be',
  subtitles: 'Feliratok',
  replay: 'Újrajátszás',
  retry: 'Újra',
  reconnecting: 'Újracsatlakozás…',
};

export default player;
