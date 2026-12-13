import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Logga in',
  signUp: 'Registrera dig',
  createAccount: 'Skapa konto',
  createYourAccount: 'Skapa ditt konto',
  signingIn: 'Loggar in...',
  creatingAccount: 'Skapar konto...',
  enterCredentials: 'Ange dina inloggningsuppgifter för att fortsätta',
  startManaging: 'Börja hantera dina videor',
  name: 'Namn',
  yourName: 'Ditt namn',
  email: 'E-post',
  emailPlaceholder: 'du@exempel.se',
  password: 'Lösenord',
  yourPassword: 'Ditt lösenord',
  minChars: 'Minst 8 tecken',
  noAccount: 'Har du inget konto?',
  haveAccount: 'Har du redan ett konto?',
  orgName: 'Organisationens namn',
  orgNamePlaceholder: 'Acme AB',
  signupCloudSubtitle: 'Skapa ditt konto och välj en plan. Du skickas vidare till vår betalleverantör för att slutföra.',
  continueToPayment: 'Fortsätt till betalning',
  redirectingToPayment: 'Skickar dig till betalningen...',
  forgotPassword: 'Glömt lösenordet?',
};

export default auth;
