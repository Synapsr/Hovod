import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videospelare',
  play: 'Spela upp',
  pause: 'Pausa',
  mute: 'Stäng av ljud',
  unmute: 'Slå på ljud',
  volume: 'Volym',
  disableSubtitles: 'Stäng av undertexter',
  enableSubtitles: 'Slå på undertexter',
  videoQuality: 'Videokvalitet',
  quality: 'Kvalitet',
  auto: 'Auto',
  speed: 'Uppspelningshastighet',
  speedShort: 'Hastighet',
  normalSpeed: 'Normal',
  settings: 'Inställningar',
  pictureInPicture: 'Bild-i-bild',
  exitPictureInPicture: 'Avsluta bild-i-bild',
  fullscreen: 'Helskärm',
  exitFullscreen: 'Avsluta helskärm',
  seek: 'Uppspelningsposition',
  seekValue: '{time} av {duration}',
  cannotLoad: 'Videon kan inte läsas in',
  subtitles: 'Undertexter',
  replay: 'Spela upp igen',
  retry: 'Försök igen',
  reconnecting: 'Återansluter…',
};

export default player;
