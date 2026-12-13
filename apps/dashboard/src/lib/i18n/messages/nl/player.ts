import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videospeler',
  play: 'Afspelen',
  pause: 'Pauzeren',
  mute: 'Dempen',
  unmute: 'Dempen opheffen',
  disableSubtitles: 'Ondertitels uitzetten',
  enableSubtitles: 'Ondertitels aanzetten',
  videoQuality: 'Videokwaliteit',
  auto: 'Auto',
  fullscreen: 'Volledig scherm',
  exitFullscreen: 'Volledig scherm sluiten',
  seek: 'Zoeken in video',
  cannotLoad: 'Deze video kan niet worden geladen',
  subtitles: 'Ondertitels',
  replay: 'Opnieuw afspelen',
  retry: 'Opnieuw proberen',
  reconnecting: 'Opnieuw verbinden…',
};

export default player;
