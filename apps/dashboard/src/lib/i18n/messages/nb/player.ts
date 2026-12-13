import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoavspiller',
  play: 'Spill av',
  pause: 'Pause',
  mute: 'Slå av lyd',
  unmute: 'Slå på lyd',
  volume: 'Volum',
  disableSubtitles: 'Slå av undertekster',
  enableSubtitles: 'Slå på undertekster',
  videoQuality: 'Videokvalitet',
  quality: 'Kvalitet',
  auto: 'Auto',
  speed: 'Avspillingshastighet',
  speedShort: 'Hastighet',
  normalSpeed: 'Normal',
  settings: 'Innstillinger',
  pictureInPicture: 'Bilde-i-bilde',
  exitPictureInPicture: 'Avslutt bilde-i-bilde',
  fullscreen: 'Fullskjerm',
  exitFullscreen: 'Avslutt fullskjerm',
  seek: 'Avspillingsposisjon',
  seekValue: '{time} av {duration}',
  cannotLoad: 'Denne videoen kan ikke lastes inn',
  subtitles: 'Undertekster',
  replay: 'Spill av igjen',
  retry: 'Prøv igjen',
  reconnecting: 'Kobler til på nytt…',
};

export default player;
