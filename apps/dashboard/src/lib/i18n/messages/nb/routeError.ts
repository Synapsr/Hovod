import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Fant ikke siden',
  notFoundBody: 'Ingen side finnes på denne adressen. Den kan være feilskrevet, eller siden er flyttet.',
  errorTitle: 'Kunne ikke vise denne siden',
  errorBody: 'Noe gikk galt da den skulle vises. Gå tilbake eller prøv igjen.',
  goBack: 'Gå tilbake',
  goToVideos: 'Gå til videoene dine',
  signIn: 'Logg inn',
  tryAgain: 'Prøv igjen',
};

export default routeError;
