import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Siden blev ikke fundet',
  notFoundBody: 'Der er ingen side på denne adresse. Den er måske stavet forkert, eller siden er flyttet.',
  errorTitle: 'Siden kunne ikke vises',
  errorBody: 'Noget gik galt under visningen. Gå tilbage, eller prøv igen.',
  goBack: 'Gå tilbage',
  goToVideos: 'Gå til dine videoer',
  signIn: 'Log ind',
  tryAgain: 'Prøv igen',
};

export default routeError;
