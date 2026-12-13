import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Видео плейър',
  play: 'Възпроизвеждане',
  pause: 'Пауза',
  mute: 'Заглушаване',
  unmute: 'Включване на звука',
  volume: 'Сила на звука',
  disableSubtitles: 'Изключване на субтитрите',
  enableSubtitles: 'Включване на субтитрите',
  videoQuality: 'Качество на видеото',
  quality: 'Качество',
  auto: 'Автоматично',
  speed: 'Скорост на възпроизвеждане',
  speedShort: 'Скорост',
  normalSpeed: 'Нормална',
  settings: 'Настройки',
  pictureInPicture: 'Картина в картината',
  exitPictureInPicture: 'Изход от картина в картината',
  fullscreen: 'Цял екран',
  exitFullscreen: 'Изход от цял екран',
  seek: 'Превъртане',
  seekValue: '{time} от {duration}',
  cannotLoad: 'Този видеоклип не може да бъде зареден',
  subtitles: 'Субтитри',
  replay: 'Повторно възпроизвеждане',
  retry: 'Нов опит',
  reconnecting: 'Повторно свързване…',
};

export default player;
