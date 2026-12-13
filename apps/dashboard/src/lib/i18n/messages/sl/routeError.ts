import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Strani ni mogoče najti',
  notFoundBody: 'Nobena stran ne ustreza temu naslovu. Morda je prišlo do tipkarske napake ali pa je bila stran premaknjena.',
  errorTitle: 'Te strani ni bilo mogoče prikazati',
  errorBody: 'Pri prikazu je prišlo do napake. Vrnite se nazaj ali poskusite znova.',
  goBack: 'Nazaj',
  goToVideos: 'Pojdi na videoposnetke',
  signIn: 'Prijava',
  tryAgain: 'Poskusi znova',
};

export default routeError;
