import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Anmelden',
  signUp: 'Registrieren',
  createAccount: 'Konto erstellen',
  createYourAccount: 'Erstellen Sie Ihr Konto',
  signingIn: 'Anmelden...',
  creatingAccount: 'Konto wird erstellt...',
  enterCredentials: 'Geben Sie Ihre Zugangsdaten ein, um fortzufahren',
  startManaging: 'Beginnen Sie mit der Verwaltung Ihrer Videos',
  name: 'Name',
  yourName: 'Ihr Name',
  email: 'E-Mail',
  emailPlaceholder: 'sie@beispiel.de',
  password: 'Passwort',
  yourPassword: 'Ihr Passwort',
  minChars: 'Mind. 8 Zeichen',
  noAccount: 'Noch kein Konto?',
  haveAccount: 'Bereits ein Konto?',
  orgName: 'Name der Organisation',
  orgNamePlaceholder: 'Acme GmbH',
  signupCloudSubtitle: 'Erstellen Sie Ihr Konto und wählen Sie einen Tarif. Zum Abschluss werden Sie zu unserem Zahlungsanbieter weitergeleitet.',
  continueToPayment: 'Weiter zur Zahlung',
  redirectingToPayment: 'Weiterleitung zur Zahlung...',
  forgotPassword: 'Passwort vergessen?',
};

export default auth;
