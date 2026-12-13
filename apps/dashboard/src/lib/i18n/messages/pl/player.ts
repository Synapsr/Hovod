import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Odtwarzacz wideo',
  play: 'Odtwórz',
  pause: 'Wstrzymaj',
  mute: 'Wycisz',
  unmute: 'Wyłącz wyciszenie',
  disableSubtitles: 'Wyłącz napisy',
  enableSubtitles: 'Włącz napisy',
  videoQuality: 'Jakość wideo',
  auto: 'Auto',
  fullscreen: 'Pełny ekran',
  exitFullscreen: 'Opuść pełny ekran',
  seek: 'Przewiń',
  cannotLoad: 'Nie można wczytać tego filmu',
  subtitles: 'Napisy',
  replay: 'Odtwórz ponownie',
  retry: 'Spróbuj ponownie',
  reconnecting: 'Ponowne łączenie…',
};

export default player;
