import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Stranica nije pronađena',
  notFoundBody: 'Nijedna stranica ne odgovara ovoj adresi. Možda je pogrešno upisana ili je premještena.',
  errorTitle: 'Ova stranica nije mogla biti prikazana',
  errorBody: 'Došlo je do pogreške prilikom prikaza. Vratite se natrag ili pokušajte ponovno.',
  goBack: 'Natrag',
  goToVideos: 'Idi na videozapise',
  signIn: 'Prijava',
  tryAgain: 'Pokušaj ponovno',
};

export default routeError;
