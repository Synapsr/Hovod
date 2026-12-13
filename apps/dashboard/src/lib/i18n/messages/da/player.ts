import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoafspiller',
  play: 'Afspil',
  pause: 'Pause',
  mute: 'Slå lyd fra',
  unmute: 'Slå lyd til',
  volume: 'Lydstyrke',
  disableSubtitles: 'Slå undertekster fra',
  enableSubtitles: 'Slå undertekster til',
  videoQuality: 'Videokvalitet',
  quality: 'Kvalitet',
  auto: 'Auto',
  speed: 'Afspilningshastighed',
  speedShort: 'Hastighed',
  normalSpeed: 'Normal',
  settings: 'Indstillinger',
  pictureInPicture: 'Billede i billede',
  exitPictureInPicture: 'Afslut billede i billede',
  fullscreen: 'Fuld skærm',
  exitFullscreen: 'Afslut fuld skærm',
  seek: 'Afspilningsposition',
  seekValue: '{time} af {duration}',
  cannotLoad: 'Videoen kan ikke indlæses',
  subtitles: 'Undertekster',
  replay: 'Afspil igen',
  retry: 'Prøv igen',
  reconnecting: 'Genopretter forbindelse…',
};

export default player;
