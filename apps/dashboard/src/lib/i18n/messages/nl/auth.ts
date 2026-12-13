import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Inloggen',
  signUp: 'Registreren',
  createAccount: 'Account aanmaken',
  createYourAccount: 'Maak je account aan',
  signingIn: 'Inloggen...',
  creatingAccount: 'Account aanmaken...',
  enterCredentials: 'Voer je gegevens in om door te gaan',
  startManaging: 'Begin met het beheren van je video’s',
  name: 'Naam',
  yourName: 'Je naam',
  email: 'E-mail',
  emailPlaceholder: 'jij@voorbeeld.nl',
  password: 'Wachtwoord',
  yourPassword: 'Je wachtwoord',
  minChars: 'Min. 8 tekens',
  noAccount: 'Nog geen account?',
  haveAccount: 'Heb je al een account?',
  orgName: 'Naam van de organisatie',
  orgNamePlaceholder: 'Acme B.V.',
  signupCloudSubtitle: 'Maak je account aan en kies een abonnement. Je wordt doorgestuurd naar onze betaalprovider om af te ronden.',
  continueToPayment: 'Doorgaan naar betaling',
  redirectingToPayment: 'Doorsturen naar betaling...',
  forgotPassword: 'Wachtwoord vergeten?',
};

export default auth;
