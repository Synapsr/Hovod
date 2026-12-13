import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Seite nicht gefunden',
  notFoundBody: 'Zu dieser Adresse gibt es keine Seite. Sie wurde vielleicht falsch eingegeben, oder die Seite wurde verschoben.',
  errorTitle: 'Diese Seite konnte nicht angezeigt werden',
  errorBody: 'Beim Anzeigen ist ein Fehler aufgetreten. Gehen Sie zurück oder versuchen Sie es erneut.',
  goBack: 'Zurück',
  goToVideos: 'Zu Ihren Videos',
  signIn: 'Anmelden',
  tryAgain: 'Erneut versuchen',
};

export default routeError;
