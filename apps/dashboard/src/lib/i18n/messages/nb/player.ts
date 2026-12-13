import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoavspiller',
  play: 'Spill av',
  pause: 'Pause',
  mute: 'Slå av lyd',
  unmute: 'Slå på lyd',
  disableSubtitles: 'Slå av undertekster',
  enableSubtitles: 'Slå på undertekster',
  videoQuality: 'Videokvalitet',
  auto: 'Auto',
  fullscreen: 'Fullskjerm',
  exitFullscreen: 'Avslutt fullskjerm',
  seek: 'Spol',
  cannotLoad: 'Denne videoen kan ikke lastes inn',
  subtitles: 'Undertekster',
  replay: 'Spill av igjen',
  retry: 'Prøv igjen',
  reconnecting: 'Kobler til på nytt…',
};

export default player;
