import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Player video',
  play: 'Riproduci',
  pause: 'Pausa',
  mute: 'Disattiva audio',
  unmute: 'Attiva audio',
  disableSubtitles: 'Disattiva sottotitoli',
  enableSubtitles: 'Attiva sottotitoli',
  videoQuality: 'Qualità video',
  auto: 'Auto',
  fullscreen: 'Schermo intero',
  exitFullscreen: 'Esci da schermo intero',
  seek: 'Cerca',
  cannotLoad: 'Impossibile caricare questo video',
  subtitles: 'Sottotitoli',
  replay: 'Riguarda',
  retry: 'Riprova',
  reconnecting: 'Riconnessione…',
};

export default player;
