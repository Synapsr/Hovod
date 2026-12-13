import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Video atskaņotājs',
  play: 'Atskaņot',
  pause: 'Pauzēt',
  mute: 'Izslēgt skaņu',
  unmute: 'Ieslēgt skaņu',
  disableSubtitles: 'Izslēgt subtitrus',
  enableSubtitles: 'Ieslēgt subtitrus',
  videoQuality: 'Video kvalitāte',
  auto: 'Automātiski',
  fullscreen: 'Pilnekrāna režīms',
  exitFullscreen: 'Iziet no pilnekrāna režīma',
  seek: 'Pārtīt',
  cannotLoad: 'Video nevar ielādēt',
  subtitles: 'Subtitri',
  replay: 'Atskaņot vēlreiz',
  retry: 'Mēģināt vēlreiz',
  reconnecting: 'Atjauno savienojumu…',
};

export default player;
