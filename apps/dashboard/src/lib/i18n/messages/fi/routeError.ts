import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Sivua ei löytynyt',
  notFoundBody: 'Tällä osoitteella ei ole sivua. Osoite voi olla kirjoitettu väärin, tai sivu on siirretty.',
  errorTitle: 'Sivua ei voitu näyttää',
  errorBody: 'Jokin meni vikaan sivua näytettäessä. Palaa takaisin tai yritä uudelleen.',
  goBack: 'Palaa takaisin',
  goToVideos: 'Siirry videoihisi',
  signIn: 'Kirjaudu sisään',
  tryAgain: 'Yritä uudelleen',
};

export default routeError;
