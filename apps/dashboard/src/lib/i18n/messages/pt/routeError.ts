import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Página não encontrada',
  notFoundBody: 'Nenhuma página corresponde a este endereço. Pode estar mal escrito ou a página foi movida.',
  errorTitle: 'Não foi possível mostrar esta página',
  errorBody: 'Algo correu mal ao apresentá-la. Volte atrás ou tente novamente.',
  goBack: 'Voltar atrás',
  goToVideos: 'Ir para os seus vídeos',
  signIn: 'Iniciar sessão',
  tryAgain: 'Tentar novamente',
};

export default routeError;
