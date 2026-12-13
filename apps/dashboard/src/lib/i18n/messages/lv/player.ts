import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Video atskaņotājs',
  play: 'Atskaņot',
  pause: 'Pauzēt',
  mute: 'Izslēgt skaņu',
  unmute: 'Ieslēgt skaņu',
  volume: 'Skaļums',
  disableSubtitles: 'Izslēgt subtitrus',
  enableSubtitles: 'Ieslēgt subtitrus',
  videoQuality: 'Video kvalitāte',
  quality: 'Kvalitāte',
  auto: 'Automātiski',
  speed: 'Atskaņošanas ātrums',
  speedShort: 'Ātrums',
  normalSpeed: 'Parasts',
  settings: 'Iestatījumi',
  pictureInPicture: 'Attēls attēlā',
  exitPictureInPicture: 'Iziet no režīma „Attēls attēlā”',
  fullscreen: 'Pilnekrāna režīms',
  exitFullscreen: 'Iziet no pilnekrāna režīma',
  seek: 'Pārtīt',
  seekValue: '{time} no {duration}',
  cannotLoad: 'Video nevar ielādēt',
  subtitles: 'Subtitri',
  replay: 'Atskaņot vēlreiz',
  retry: 'Mēģināt vēlreiz',
  reconnecting: 'Atjauno savienojumu…',
};

export default player;
