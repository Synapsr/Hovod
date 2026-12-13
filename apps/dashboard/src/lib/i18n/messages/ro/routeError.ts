import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Pagină negăsită',
  notFoundBody: 'Nicio pagină nu corespunde acestei adrese. Este posibil să fie scrisă greșit sau să fi fost mutată.',
  errorTitle: 'Această pagină nu a putut fi afișată',
  errorBody: 'A apărut o eroare la afișarea ei. Întoarceți-vă sau reîncercați.',
  goBack: 'Înapoi',
  goToVideos: 'Mergi la videoclipuri',
  signIn: 'Autentificare',
  tryAgain: 'Reîncearcă',
};

export default routeError;
