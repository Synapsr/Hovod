import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Leitor de vídeo',
  play: 'Reproduzir',
  pause: 'Pausa',
  mute: 'Desativar som',
  unmute: 'Ativar som',
  disableSubtitles: 'Desativar legendas',
  enableSubtitles: 'Ativar legendas',
  videoQuality: 'Qualidade do vídeo',
  auto: 'Auto',
  fullscreen: 'Ecrã inteiro',
  exitFullscreen: 'Sair do ecrã inteiro',
  seek: 'Procurar',
  cannotLoad: 'Não é possível carregar este vídeo',
  subtitles: 'Legendas',
  replay: 'Ver novamente',
  retry: 'Tentar novamente',
  reconnecting: 'A restabelecer ligação…',
};

export default player;
