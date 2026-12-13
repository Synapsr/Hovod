import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Vaizdo leistuvas',
  play: 'Leisti',
  pause: 'Pristabdyti',
  mute: 'Nutildyti',
  unmute: 'Įjungti garsą',
  volume: 'Garsumas',
  disableSubtitles: 'Išjungti subtitrus',
  enableSubtitles: 'Įjungti subtitrus',
  videoQuality: 'Vaizdo kokybė',
  quality: 'Kokybė',
  auto: 'Automatiškai',
  speed: 'Atkūrimo greitis',
  speedShort: 'Greitis',
  normalSpeed: 'Įprastas',
  settings: 'Nustatymai',
  pictureInPicture: 'Vaizdas vaizde',
  exitPictureInPicture: 'Išjungti vaizdą vaizde',
  fullscreen: 'Visas ekranas',
  exitFullscreen: 'Išeiti iš viso ekrano režimo',
  seek: 'Pereiti į kitą vietą',
  seekValue: '{time} iš {duration}',
  cannotLoad: 'Nepavyksta įkelti vaizdo įrašo',
  subtitles: 'Subtitrai',
  replay: 'Leisti iš naujo',
  retry: 'Bandyti dar kartą',
  reconnecting: 'Jungiamasi iš naujo…',
};

export default player;
