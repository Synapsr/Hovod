import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Stránka nenalezena',
  notFoundBody: 'Této adrese neodpovídá žádná stránka. Možná obsahuje překlep nebo byla přesunuta.',
  errorTitle: 'Tuto stránku nelze zobrazit',
  errorBody: 'Při zobrazování došlo k chybě. Vraťte se zpět nebo to zkuste znovu.',
  goBack: 'Zpět',
  goToVideos: 'Přejít na videa',
  signIn: 'Přihlásit se',
  tryAgain: 'Zkusit znovu',
};

export default routeError;
