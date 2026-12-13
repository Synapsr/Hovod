import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Bejelentkezés',
  signUp: 'Regisztráció',
  createAccount: 'Fiók létrehozása',
  createYourAccount: 'Hozza létre fiókját',
  signingIn: 'Bejelentkezés...',
  creatingAccount: 'Fiók létrehozása...',
  enterCredentials: 'A folytatáshoz adja meg belépési adatait',
  startManaging: 'Kezdje el kezelni videóit',
  name: 'Név',
  yourName: 'Az Ön neve',
  email: 'E-mail-cím',
  emailPlaceholder: 'you@example.com',
  password: 'Jelszó',
  yourPassword: 'Az Ön jelszava',
  minChars: 'Legalább 8 karakter',
  noAccount: 'Még nincs fiókja?',
  haveAccount: 'Már van fiókja?',
  orgName: 'Szervezet neve',
  orgNamePlaceholder: 'Acme Inc.',
  signupCloudSubtitle: 'Hozzon létre fiókot, és válasszon csomagot. A befejezéshez átirányítjuk fizetési szolgáltatónkhoz.',
  continueToPayment: 'Tovább a fizetéshez',
  redirectingToPayment: 'Átirányítás a fizetéshez...',
  forgotPassword: 'Elfelejtette jelszavát?',
};

export default auth;
