import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Prijava',
  signUp: 'Registracija',
  createAccount: 'Stvori račun',
  createYourAccount: 'Stvorite svoj račun',
  signingIn: 'Prijavljivanje...',
  creatingAccount: 'Stvaranje računa...',
  enterCredentials: 'Unesite svoje podatke za prijavu za nastavak',
  startManaging: 'Počnite upravljati svojim videozapisima',
  name: 'Ime',
  yourName: 'Vaše ime',
  email: 'E-pošta',
  emailPlaceholder: 'vi@primjer.hr',
  password: 'Lozinka',
  yourPassword: 'Vaša lozinka',
  minChars: 'Najmanje 8 znakova',
  noAccount: 'Nemate račun?',
  haveAccount: 'Već imate račun?',
  orgName: 'Naziv organizacije',
  orgNamePlaceholder: 'Acme d.o.o.',
  signupCloudSubtitle: 'Stvorite račun i odaberite paket. Za dovršetak ćete biti preusmjereni našem pružatelju plaćanja.',
  continueToPayment: 'Nastavi na plaćanje',
  redirectingToPayment: 'Preusmjeravanje na plaćanje...',
  forgotPassword: 'Zaboravili ste lozinku?',
};

export default auth;
