import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Reproductor de video',
  play: 'Reproducir',
  pause: 'Pausar',
  mute: 'Silenciar',
  unmute: 'Activar sonido',
  disableSubtitles: 'Desactivar subtítulos',
  enableSubtitles: 'Activar subtítulos',
  videoQuality: 'Calidad de video',
  auto: 'Auto',
  fullscreen: 'Pantalla completa',
  exitFullscreen: 'Salir de pantalla completa',
  seek: 'Buscar',
  cannotLoad: 'Este video no se puede cargar',
  subtitles: 'Subtítulos',
  replay: 'Repetir',
  retry: 'Reintentar',
  reconnecting: 'Reconectando…',
};

export default player;
