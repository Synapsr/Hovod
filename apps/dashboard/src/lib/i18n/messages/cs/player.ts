import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videopřehrávač',
  play: 'Přehrát',
  pause: 'Pozastavit',
  mute: 'Ztlumit',
  unmute: 'Zrušit ztlumení',
  volume: 'Hlasitost',
  disableSubtitles: 'Vypnout titulky',
  enableSubtitles: 'Zapnout titulky',
  videoQuality: 'Kvalita videa',
  quality: 'Kvalita',
  auto: 'Automaticky',
  speed: 'Rychlost přehrávání',
  speedShort: 'Rychlost',
  normalSpeed: 'Normální',
  settings: 'Nastavení',
  pictureInPicture: 'Obraz v obraze',
  exitPictureInPicture: 'Ukončit obraz v obraze',
  fullscreen: 'Celá obrazovka',
  exitFullscreen: 'Ukončit celou obrazovku',
  seek: 'Posunout čas',
  seekValue: '{time} z {duration}',
  cannotLoad: 'Toto video nelze načíst',
  subtitles: 'Titulky',
  replay: 'Přehrát znovu',
  retry: 'Zkusit znovu',
  reconnecting: 'Opětovné připojování…',
};

export default player;
