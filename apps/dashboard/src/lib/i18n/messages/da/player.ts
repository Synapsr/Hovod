import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoafspiller',
  play: 'Afspil',
  pause: 'Pause',
  mute: 'Slå lyd fra',
  unmute: 'Slå lyd til',
  disableSubtitles: 'Slå undertekster fra',
  enableSubtitles: 'Slå undertekster til',
  videoQuality: 'Videokvalitet',
  auto: 'Auto',
  fullscreen: 'Fuld skærm',
  exitFullscreen: 'Afslut fuld skærm',
  seek: 'Spol',
  cannotLoad: 'Videoen kan ikke indlæses',
  subtitles: 'Undertekster',
  replay: 'Afspil igen',
  retry: 'Prøv igen',
  reconnecting: 'Genopretter forbindelse…',
};

export default player;
