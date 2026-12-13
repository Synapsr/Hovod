import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Pagina niet gevonden',
  notFoundBody: 'Er is geen pagina op dit adres. Mogelijk is het verkeerd getypt of is de pagina verplaatst.',
  errorTitle: 'Deze pagina kon niet worden getoond',
  errorBody: 'Er ging iets mis bij het weergeven. Ga terug of probeer het opnieuw.',
  goBack: 'Ga terug',
  goToVideos: 'Naar je video’s',
  signIn: 'Inloggen',
  tryAgain: 'Opnieuw proberen',
};

export default routeError;
