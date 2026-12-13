import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Player video',
  play: 'Riproduci',
  pause: 'Pausa',
  mute: 'Disattiva audio',
  unmute: 'Attiva audio',
  volume: 'Volume',
  disableSubtitles: 'Nascondi sottotitoli',
  enableSubtitles: 'Mostra sottotitoli',
  videoQuality: 'Qualità video',
  quality: 'Qualità',
  auto: 'Auto',
  speed: 'Velocità di riproduzione',
  speedShort: 'Velocità',
  normalSpeed: 'Normale',
  settings: 'Impostazioni',
  pictureInPicture: 'Picture in picture',
  exitPictureInPicture: 'Esci da picture in picture',
  fullscreen: 'Schermo intero',
  exitFullscreen: 'Esci da schermo intero',
  seek: 'Posizione di riproduzione',
  seekValue: '{time} di {duration}',
  cannotLoad: 'Impossibile caricare questo video',
  subtitles: 'Sottotitoli',
  replay: 'Riguarda',
  retry: 'Riprova',
  reconnecting: 'Riconnessione…',
};

export default player;
