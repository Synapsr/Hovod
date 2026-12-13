import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Видео плейър',
  play: 'Възпроизвеждане',
  pause: 'Пауза',
  mute: 'Заглушаване',
  unmute: 'Включване на звука',
  disableSubtitles: 'Изключване на субтитрите',
  enableSubtitles: 'Включване на субтитрите',
  videoQuality: 'Качество на видеото',
  auto: 'Автоматично',
  fullscreen: 'Цял екран',
  exitFullscreen: 'Изход от цял екран',
  seek: 'Превъртане',
  cannotLoad: 'Този видеоклип не може да бъде зареден',
  subtitles: 'Субтитри',
  replay: 'Повторно възпроизвеждане',
  retry: 'Нов опит',
  reconnecting: 'Повторно свързване…',
};

export default player;
