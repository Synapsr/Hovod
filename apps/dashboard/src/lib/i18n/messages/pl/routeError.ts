import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Nie znaleziono strony',
  notFoundBody: 'Żadna strona nie pasuje do tego adresu. Być może zawiera literówkę lub została przeniesiona.',
  errorTitle: 'Nie udało się wyświetlić tej strony',
  errorBody: 'Coś poszło nie tak podczas jej wyświetlania. Wróć lub spróbuj ponownie.',
  goBack: 'Wróć',
  goToVideos: 'Przejdź do filmów',
  signIn: 'Zaloguj się',
  tryAgain: 'Spróbuj ponownie',
};

export default routeError;
