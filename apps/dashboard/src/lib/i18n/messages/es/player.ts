import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Reproductor de vídeo',
  play: 'Reproducir',
  pause: 'Pausa',
  mute: 'Silenciar',
  unmute: 'Activar sonido',
  volume: 'Volumen',
  disableSubtitles: 'Ocultar subtítulos',
  enableSubtitles: 'Mostrar subtítulos',
  videoQuality: 'Calidad de vídeo',
  quality: 'Calidad',
  auto: 'Automática',
  speed: 'Velocidad de reproducción',
  speedShort: 'Velocidad',
  normalSpeed: 'Normal',
  settings: 'Ajustes',
  pictureInPicture: 'Imagen en imagen',
  exitPictureInPicture: 'Salir de imagen en imagen',
  fullscreen: 'Pantalla completa',
  exitFullscreen: 'Salir de pantalla completa',
  seek: 'Posición de reproducción',
  seekValue: '{time} de {duration}',
  cannotLoad: 'No se puede cargar este vídeo',
  subtitles: 'Subtítulos',
  replay: 'Volver a ver',
  retry: 'Reintentar',
  reconnecting: 'Reconectando…',
};

export default player;
