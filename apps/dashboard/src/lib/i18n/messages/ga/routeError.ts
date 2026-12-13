import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Níor aimsíodh an leathanach',
  notFoundBody: 'Níl leathanach ag an seoladh seo. Seans go bhfuil earráid sa seoladh nó gur bogadh an leathanach.',
  errorTitle: 'Níorbh fhéidir an leathanach a thaispeáint',
  errorBody: 'Tharla earráid agus é á thaispeáint. Téigh siar nó bain triail eile as.',
  goBack: 'Siar',
  goToVideos: 'Téigh chuig d’fhíseáin',
  signIn: 'Sínigh isteach',
  tryAgain: 'Bain triail eile as',
};

export default routeError;
