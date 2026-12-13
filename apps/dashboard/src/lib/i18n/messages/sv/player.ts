import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videospelare',
  play: 'Spela upp',
  pause: 'Pausa',
  mute: 'Stäng av ljud',
  unmute: 'Slå på ljud',
  disableSubtitles: 'Stäng av undertexter',
  enableSubtitles: 'Slå på undertexter',
  videoQuality: 'Videokvalitet',
  auto: 'Auto',
  fullscreen: 'Helskärm',
  exitFullscreen: 'Avsluta helskärm',
  seek: 'Spola',
  cannotLoad: 'Videon kan inte läsas in',
  subtitles: 'Undertexter',
  replay: 'Spela upp igen',
  retry: 'Försök igen',
  reconnecting: 'Återansluter…',
};

export default player;
