import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Az oldal nem található',
  notFoundBody: 'Ezen a címen nincs oldal. Lehet, hogy elírta a címet vagy az oldal elköltözött.',
  errorTitle: 'Az oldal nem jeleníthető meg',
  errorBody: 'Hiba történt a megjelenítéskor. Lépjen vissza vagy próbálja újra.',
  goBack: 'Vissza',
  goToVideos: 'Ugrás a videókhoz',
  signIn: 'Bejelentkezés',
  tryAgain: 'Újra',
};

export default routeError;
