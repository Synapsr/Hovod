import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Sie wurden eingeladen',
  joinOrg: '{org} auf Hovod beitreten',
  invitedAs: 'Eingeladen als {email}',
  accept: 'Einladung annehmen',
  accepting: 'Wird beigetreten...',
  createAccountHint: 'Wählen Sie einen Namen und ein Passwort für Ihr Konto.',
  signInHint: 'Sie haben bereits ein Hovod-Konto — mit dem Annehmen wird diese Organisation hinzugefügt.',
  invalid: 'Diese Einladung ist ungültig oder abgelaufen.',
  loading: 'Einladung wird geladen...',
  failedAccept: 'Einladung konnte nicht angenommen werden',
  passwordHint: '{email} hat bereits ein Hovod-Konto. Geben Sie dessen Passwort ein, um beizutreten.',
  passwordOf: 'Passwort für {email}',
  wrongPassword: 'Falsches Passwort für dieses Konto.',
  otherAccount: 'Sie sind als {current} angemeldet. Beim Annehmen wird dieser Browser mit {invited} angemeldet.',
  loadFailed: 'Die Einladung konnte nicht geladen werden. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.',
};

export default invite;
