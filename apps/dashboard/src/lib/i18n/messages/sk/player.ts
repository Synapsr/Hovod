import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoprehrávač',
  play: 'Prehrať',
  pause: 'Pozastaviť',
  mute: 'Stlmiť',
  unmute: 'Zrušiť stlmenie',
  volume: 'Hlasitosť',
  disableSubtitles: 'Vypnúť titulky',
  enableSubtitles: 'Zapnúť titulky',
  videoQuality: 'Kvalita videa',
  quality: 'Kvalita',
  auto: 'Automaticky',
  speed: 'Rýchlosť prehrávania',
  speedShort: 'Rýchlosť',
  normalSpeed: 'Normálna',
  settings: 'Nastavenia',
  pictureInPicture: 'Obraz v obraze',
  exitPictureInPicture: 'Ukončiť obraz v obraze',
  fullscreen: 'Celá obrazovka',
  exitFullscreen: 'Ukončiť celú obrazovku',
  seek: 'Posunúť čas',
  seekValue: '{time} z {duration}',
  cannotLoad: 'Toto video sa nedá načítať',
  subtitles: 'Titulky',
  replay: 'Prehrať znova',
  retry: 'Skúsiť znova',
  reconnecting: 'Opätovné pripájanie…',
};

export default player;
