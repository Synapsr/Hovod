import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videopredvajalnik',
  play: 'Predvajaj',
  pause: 'Premor',
  mute: 'Utišaj',
  unmute: 'Vklopi zvok',
  disableSubtitles: 'Izklopi podnapise',
  enableSubtitles: 'Vklopi podnapise',
  videoQuality: 'Kakovost videa',
  auto: 'Samodejno',
  fullscreen: 'Celozaslonski način',
  exitFullscreen: 'Izhod iz celozaslonskega načina',
  seek: 'Iskanje po času',
  cannotLoad: 'Tega videoposnetka ni mogoče naložiti',
  subtitles: 'Podnapisi',
  replay: 'Predvajaj znova',
  retry: 'Poskusi znova',
  reconnecting: 'Ponovno vzpostavljanje povezave…',
};

export default player;
