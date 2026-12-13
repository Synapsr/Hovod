import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Prijava',
  signUp: 'Registracija',
  createAccount: 'Ustvari račun',
  createYourAccount: 'Ustvarite svoj račun',
  signingIn: 'Prijavljanje...',
  creatingAccount: 'Ustvarjanje računa...',
  enterCredentials: 'Za nadaljevanje vnesite svoje prijavne podatke',
  startManaging: 'Začnite upravljati svoje videoposnetke',
  name: 'Ime',
  yourName: 'Vaše ime',
  email: 'E-pošta',
  emailPlaceholder: 'vi@primer.si',
  password: 'Geslo',
  yourPassword: 'Vaše geslo',
  minChars: 'Najmanj 8 znakov',
  noAccount: 'Še nimate računa?',
  haveAccount: 'Že imate račun?',
  orgName: 'Ime organizacije',
  orgNamePlaceholder: 'Acme d.o.o.',
  signupCloudSubtitle: 'Ustvarite račun in izberite paket. Za dokončanje boste preusmerjeni k našemu ponudniku plačil.',
  continueToPayment: 'Nadaljuj na plačilo',
  redirectingToPayment: 'Preusmerjanje na plačilo...',
  forgotPassword: 'Ste pozabili geslo?',
};

export default auth;
