import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videospeler',
  play: 'Afspelen',
  pause: 'Pauzeren',
  mute: 'Dempen',
  unmute: 'Dempen opheffen',
  volume: 'Volume',
  disableSubtitles: 'Ondertitels uit',
  enableSubtitles: 'Ondertitels aan',
  videoQuality: 'Videokwaliteit',
  quality: 'Kwaliteit',
  auto: 'Auto',
  speed: 'Afspeelsnelheid',
  speedShort: 'Snelheid',
  normalSpeed: 'Normaal',
  settings: 'Instellingen',
  pictureInPicture: 'Beeld-in-beeld',
  exitPictureInPicture: 'Beeld-in-beeld sluiten',
  fullscreen: 'Volledig scherm',
  exitFullscreen: 'Volledig scherm sluiten',
  seek: 'Afspeelpositie',
  seekValue: '{time} van {duration}',
  cannotLoad: 'Deze video kan niet worden geladen',
  subtitles: 'Ondertitels',
  replay: 'Opnieuw afspelen',
  retry: 'Opnieuw proberen',
  reconnecting: 'Opnieuw verbinden…',
};

export default player;
