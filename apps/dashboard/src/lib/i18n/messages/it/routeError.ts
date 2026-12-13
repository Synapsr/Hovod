import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Pagina non trovata',
  notFoundBody: 'Nessuna pagina corrisponde a questo indirizzo. Potrebbe essere scritto male o la pagina è stata spostata.',
  errorTitle: 'Impossibile mostrare questa pagina',
  errorBody: 'Qualcosa è andato storto durante la visualizzazione. Torna indietro o riprova.',
  goBack: 'Torna indietro',
  goToVideos: 'Vai ai tuoi video',
  signIn: 'Accedi',
  tryAgain: 'Riprova',
};

export default routeError;
