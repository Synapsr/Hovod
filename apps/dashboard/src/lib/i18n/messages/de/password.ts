import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Passwort zurücksetzen',
  forgotBody: 'Geben Sie Ihre E-Mail-Adresse ein, wir senden Ihnen einen Link zum Zurücksetzen.',
  sendLink: 'Link senden',
  sending: 'Wird gesendet...',
  sentTitle: 'Prüfen Sie Ihr Postfach',
  sentBody: 'Falls für {email} ein Konto besteht, ist ein Link unterwegs.',
  noEmailTitle: 'E-Mail ist auf diesem Server nicht konfiguriert',
  noEmailHint: 'Der Befehl gibt einen einmaligen Link aus, der eine Stunde gültig ist. Läuft Hovod aus dem Quellcode? Verwenden Sie node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Dieser Server kann keine E-Mails senden. Den Link zum Zurücksetzen erstellt der Administrator mit diesem Befehl:',
  noEmailYourEmail: 'Ihre E-Mail-Adresse (wird in den Befehl eingesetzt)',
  noEmailCommand: 'Befehl für den Server-Administrator',
  sentHelp: 'Nach einigen Minuten nichts erhalten? Prüfen Sie den Spam-Ordner oder versuchen Sie eine andere Adresse.',
  tryAnotherEmail: 'Andere Adresse verwenden',
  resetBody: 'Wählen Sie ein neues Passwort für Ihr Hovod-Konto.',
  requestNewLink: 'Neuen Link anfordern',
};

export default password;
