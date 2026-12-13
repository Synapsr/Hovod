import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Page introuvable',
  notFoundBody: 'Aucune page ne correspond à cette adresse. Elle a peut-être été mal saisie, ou la page a été déplacée.',
  errorTitle: 'Impossible d’afficher cette page',
  errorBody: 'Un problème est survenu pendant son affichage. Revenez en arrière ou réessayez.',
  goBack: 'Retour',
  goToVideos: 'Aller à vos vidéos',
  signIn: 'Se connecter',
  tryAgain: 'Réessayer',
};

export default routeError;
