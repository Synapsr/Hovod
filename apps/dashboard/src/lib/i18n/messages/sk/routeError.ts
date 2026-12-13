import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Stránka sa nenašla',
  notFoundBody: 'Tejto adrese nezodpovedá žiadna stránka. Možno obsahuje preklep alebo bola presunutá.',
  errorTitle: 'Túto stránku sa nepodarilo zobraziť',
  errorBody: 'Pri zobrazovaní došlo k chybe. Vráťte sa späť alebo to skúste znova.',
  goBack: 'Späť',
  goToVideos: 'Prejsť na videá',
  signIn: 'Prihlásiť sa',
  tryAgain: 'Skúsiť znova',
};

export default routeError;
