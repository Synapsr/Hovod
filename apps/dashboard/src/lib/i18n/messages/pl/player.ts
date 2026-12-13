import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Odtwarzacz wideo',
  play: 'Odtwórz',
  pause: 'Wstrzymaj',
  mute: 'Wycisz',
  unmute: 'Wyłącz wyciszenie',
  volume: 'Głośność',
  disableSubtitles: 'Wyłącz napisy',
  enableSubtitles: 'Włącz napisy',
  videoQuality: 'Jakość wideo',
  quality: 'Jakość',
  auto: 'Auto',
  speed: 'Prędkość odtwarzania',
  speedShort: 'Prędkość',
  normalSpeed: 'Normalna',
  settings: 'Ustawienia',
  pictureInPicture: 'Obraz w obrazie',
  exitPictureInPicture: 'Zamknij obraz w obrazie',
  fullscreen: 'Pełny ekran',
  exitFullscreen: 'Opuść pełny ekran',
  seek: 'Przewiń',
  seekValue: '{time} z {duration}',
  cannotLoad: 'Nie można wczytać tego filmu',
  subtitles: 'Napisy',
  replay: 'Odtwórz ponownie',
  retry: 'Spróbuj ponownie',
  reconnecting: 'Ponowne łączenie…',
};

export default player;
