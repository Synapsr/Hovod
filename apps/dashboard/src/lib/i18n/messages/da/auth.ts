import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Log ind',
  signUp: 'Tilmeld dig',
  createAccount: 'Opret konto',
  createYourAccount: 'Opret din konto',
  signingIn: 'Logger ind...',
  creatingAccount: 'Opretter konto...',
  enterCredentials: 'Angiv dine loginoplysninger for at fortsætte',
  startManaging: 'Kom i gang med at administrere dine videoer',
  name: 'Navn',
  yourName: 'Dit navn',
  email: 'E-mail',
  emailPlaceholder: 'dig@eksempel.dk',
  password: 'Adgangskode',
  yourPassword: 'Din adgangskode',
  minChars: 'Mindst 8 tegn',
  noAccount: 'Har du ikke en konto?',
  haveAccount: 'Har du allerede en konto?',
  orgName: 'Organisationens navn',
  orgNamePlaceholder: 'Acme ApS',
  signupCloudSubtitle: 'Opret din konto, og vælg et abonnement. Du sendes videre til vores betalingsudbyder for at afslutte.',
  continueToPayment: 'Fortsæt til betaling',
  redirectingToPayment: 'Sender dig til betaling...',
  forgotPassword: 'Glemt din adgangskode?',
};

export default auth;
