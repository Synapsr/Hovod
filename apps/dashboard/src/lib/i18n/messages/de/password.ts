import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Passwort zurücksetzen',
  forgotBody: 'Geben Sie Ihre E-Mail-Adresse ein, wir senden Ihnen einen Link zum Zurücksetzen.',
  sendLink: 'Link senden',
  sending: 'Wird gesendet...',
  sentTitle: 'Prüfen Sie Ihr Postfach',
  sentBody: 'Falls für {email} ein Konto besteht, ist ein Link unterwegs.',
  noEmailTitle: 'E-Mail ist auf diesem Server nicht konfiguriert',
  noEmailHint: 'Ein Administrator kann auf dem Server einen einmaligen Link erzeugen: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Neues Passwort wählen',
  newPassword: 'Neues Passwort',
  confirmPassword: 'Passwort bestätigen',
  mismatch: 'Die beiden Passwörter stimmen nicht überein.',
  updateCta: 'Passwort aktualisieren',
  updating: 'Wird aktualisiert...',
  doneTitle: 'Passwort aktualisiert',
  doneBody: 'Sie können sich jetzt mit Ihrem neuen Passwort anmelden.',
  invalidToken: 'Dieser Link ist ungültig oder abgelaufen.',
  backToSignIn: 'Zurück zur Anmeldung',
};

export default password;
