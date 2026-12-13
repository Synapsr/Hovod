import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Kirjaudu sisään',
  signUp: 'Rekisteröidy',
  createAccount: 'Luo tili',
  createYourAccount: 'Luo tilisi',
  signingIn: 'Kirjaudutaan sisään...',
  creatingAccount: 'Luodaan tiliä...',
  enterCredentials: 'Jatka antamalla kirjautumistietosi',
  startManaging: 'Aloita videoidesi hallinta',
  name: 'Nimi',
  yourName: 'Nimesi',
  email: 'Sähköposti',
  emailPlaceholder: 'sina@esimerkki.fi',
  password: 'Salasana',
  yourPassword: 'Salasanasi',
  minChars: 'Vähintään 8 merkkiä',
  noAccount: 'Eikö sinulla ole tiliä?',
  haveAccount: 'Onko sinulla jo tili?',
  orgName: 'Organisaation nimi',
  orgNamePlaceholder: 'Acme Oy',
  signupCloudSubtitle: 'Luo tili ja valitse paketti. Sinut ohjataan maksupalveluumme viimeistelemään tilaus.',
  continueToPayment: 'Siirry maksamaan',
  redirectingToPayment: 'Siirrytään maksamaan...',
  forgotPassword: 'Unohditko salasanasi?',
};

export default auth;
