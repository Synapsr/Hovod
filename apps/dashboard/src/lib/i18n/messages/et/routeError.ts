import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Lehte ei leitud',
  notFoundBody: 'Sellel aadressil pole lehte. Aadress võib olla valesti kirjutatud või leht teisaldatud.',
  errorTitle: 'Lehte ei saanud kuvada',
  errorBody: 'Kuvamisel tekkis viga. Mine tagasi või proovi uuesti.',
  goBack: 'Tagasi',
  goToVideos: 'Ava oma videod',
  signIn: 'Logi sisse',
  tryAgain: 'Proovi uuesti',
};

export default routeError;
