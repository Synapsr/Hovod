import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Leitor de vídeo',
  play: 'Reproduzir',
  pause: 'Pausa',
  mute: 'Desativar som',
  unmute: 'Ativar som',
  volume: 'Volume',
  disableSubtitles: 'Ocultar legendas',
  enableSubtitles: 'Mostrar legendas',
  videoQuality: 'Qualidade do vídeo',
  quality: 'Qualidade',
  auto: 'Auto',
  speed: 'Velocidade de reprodução',
  speedShort: 'Velocidade',
  normalSpeed: 'Normal',
  settings: 'Definições',
  pictureInPicture: 'Imagem na imagem',
  exitPictureInPicture: 'Sair de imagem na imagem',
  fullscreen: 'Ecrã inteiro',
  exitFullscreen: 'Sair do ecrã inteiro',
  seek: 'Posição de reprodução',
  seekValue: '{time} de {duration}',
  cannotLoad: 'Não é possível carregar este vídeo',
  subtitles: 'Legendas',
  replay: 'Ver novamente',
  retry: 'Tentar novamente',
  reconnecting: 'A restabelecer ligação…',
};

export default player;
