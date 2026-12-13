import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Lapa nav atrasta',
  notFoundBody: 'Šajā adresē nav lapas. Iespējams, adrese ir nepareiza vai lapa ir pārvietota.',
  errorTitle: 'Neizdevās parādīt lapu',
  errorBody: 'Attēlojot lapu, radās kļūda. Atgriezieties vai mēģiniet vēlreiz.',
  goBack: 'Atpakaļ',
  goToVideos: 'Doties uz saviem video',
  signIn: 'Pierakstīties',
  tryAgain: 'Mēģināt vēlreiz',
};

export default routeError;
