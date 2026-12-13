import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Puslapis nerastas',
  notFoundBody: 'Šiuo adresu puslapio nėra. Galbūt adresas įvestas klaidingai arba puslapis perkeltas.',
  errorTitle: 'Nepavyko parodyti puslapio',
  errorBody: 'Rodant įvyko klaida. Grįžkite arba bandykite dar kartą.',
  goBack: 'Grįžti',
  goToVideos: 'Eiti į savo vaizdo įrašus',
  signIn: 'Prisijungti',
  tryAgain: 'Bandyti dar kartą',
};

export default routeError;
