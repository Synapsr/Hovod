import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videopřehrávač',
  play: 'Přehrát',
  pause: 'Pozastavit',
  mute: 'Ztlumit',
  unmute: 'Zrušit ztlumení',
  disableSubtitles: 'Vypnout titulky',
  enableSubtitles: 'Zapnout titulky',
  videoQuality: 'Kvalita videa',
  auto: 'Automaticky',
  fullscreen: 'Celá obrazovka',
  exitFullscreen: 'Ukončit celou obrazovku',
  seek: 'Posunout čas',
  cannotLoad: 'Toto video nelze načíst',
  subtitles: 'Titulky',
  replay: 'Přehrát znovu',
  retry: 'Zkusit znovu',
  reconnecting: 'Opětovné připojování…',
};

export default player;
