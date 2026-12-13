import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Logg inn',
  signUp: 'Registrer deg',
  createAccount: 'Opprett konto',
  createYourAccount: 'Opprett kontoen din',
  signingIn: 'Logger inn...',
  creatingAccount: 'Oppretter konto...',
  enterCredentials: 'Skriv inn påloggingsopplysningene dine for å fortsette',
  startManaging: 'Kom i gang med å administrere videoene dine',
  name: 'Navn',
  yourName: 'Navnet ditt',
  email: 'E-post',
  emailPlaceholder: 'deg@eksempel.no',
  password: 'Passord',
  yourPassword: 'Passordet ditt',
  minChars: 'Minst 8 tegn',
  noAccount: 'Har du ikke en konto?',
  haveAccount: 'Har du allerede en konto?',
  orgName: 'Navn på organisasjonen',
  orgNamePlaceholder: 'Acme AS',
  signupCloudSubtitle: 'Opprett kontoen din og velg et abonnement. Du sendes videre til betalingsleverandøren vår for å fullføre.',
  continueToPayment: 'Fortsett til betaling',
  redirectingToPayment: 'Sender deg til betaling...',
  forgotPassword: 'Glemt passordet?',
};

export default auth;
