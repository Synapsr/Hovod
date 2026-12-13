import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Página no encontrada',
  notFoundBody: 'Ninguna página coincide con esta dirección. Puede que esté mal escrita o que la página se haya movido.',
  errorTitle: 'No se ha podido mostrar esta página',
  errorBody: 'Algo ha fallado al mostrarla. Vuelve atrás o inténtalo de nuevo.',
  goBack: 'Volver',
  goToVideos: 'Ir a tus vídeos',
  signIn: 'Iniciar sesión',
  tryAgain: 'Reintentar',
};

export default routeError;
