import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Vaizdo leistuvas',
  play: 'Leisti',
  pause: 'Pristabdyti',
  mute: 'Nutildyti',
  unmute: 'Įjungti garsą',
  disableSubtitles: 'Išjungti subtitrus',
  enableSubtitles: 'Įjungti subtitrus',
  videoQuality: 'Vaizdo kokybė',
  auto: 'Automatiškai',
  fullscreen: 'Visas ekranas',
  exitFullscreen: 'Išeiti iš viso ekrano režimo',
  seek: 'Pereiti į kitą vietą',
  cannotLoad: 'Nepavyksta įkelti vaizdo įrašo',
  subtitles: 'Subtitrai',
  replay: 'Leisti iš naujo',
  retry: 'Bandyti dar kartą',
  reconnecting: 'Jungiamasi iš naujo…',
};

export default player;
