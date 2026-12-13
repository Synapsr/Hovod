import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Sidan hittades inte',
  notFoundBody: 'Ingen sida finns på den här adressen. Den kan vara felstavad, eller så har sidan flyttats.',
  errorTitle: 'Sidan kunde inte visas',
  errorBody: 'Något gick fel när den skulle visas. Gå tillbaka eller försök igen.',
  goBack: 'Gå tillbaka',
  goToVideos: 'Gå till dina videor',
  signIn: 'Logga in',
  tryAgain: 'Försök igen',
};

export default routeError;
