import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videopredvajalnik',
  play: 'Predvajaj',
  pause: 'Premor',
  mute: 'Utišaj',
  unmute: 'Vklopi zvok',
  volume: 'Glasnost',
  disableSubtitles: 'Izklopi podnapise',
  enableSubtitles: 'Vklopi podnapise',
  videoQuality: 'Kakovost videa',
  quality: 'Kakovost',
  auto: 'Samodejno',
  speed: 'Hitrost predvajanja',
  speedShort: 'Hitrost',
  normalSpeed: 'Običajna',
  settings: 'Nastavitve',
  pictureInPicture: 'Slika v sliki',
  exitPictureInPicture: 'Zapri sliko v sliki',
  fullscreen: 'Celozaslonski način',
  exitFullscreen: 'Izhod iz celozaslonskega načina',
  seek: 'Iskanje po času',
  seekValue: '{time} od {duration}',
  cannotLoad: 'Tega videoposnetka ni mogoče naložiti',
  subtitles: 'Podnapisi',
  replay: 'Predvajaj znova',
  retry: 'Poskusi znova',
  reconnecting: 'Ponovno vzpostavljanje povezave…',
};

export default player;
