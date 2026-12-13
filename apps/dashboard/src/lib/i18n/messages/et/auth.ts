import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Logi sisse',
  signUp: 'Registreeru',
  createAccount: 'Loo konto',
  createYourAccount: 'Loo oma konto',
  signingIn: 'Sisselogimine...',
  creatingAccount: 'Konto loomine...',
  enterCredentials: 'Jätkamiseks sisesta oma sisselogimisandmed',
  startManaging: 'Alusta videote haldamist',
  name: 'Nimi',
  yourName: 'Sinu nimi',
  email: 'E-post',
  emailPlaceholder: 'you@example.com',
  password: 'Parool',
  yourPassword: 'Sinu parool',
  minChars: 'Vähemalt 8 tähemärki',
  noAccount: 'Pole veel kontot?',
  haveAccount: 'Konto on juba olemas?',
  orgName: 'Organisatsiooni nimi',
  orgNamePlaceholder: 'Acme Inc.',
  signupCloudSubtitle: 'Loo konto ja vali pakett. Lõpetamiseks suuname sind makseteenuse pakkuja lehele.',
  continueToPayment: 'Jätka maksmisega',
  redirectingToPayment: 'Suunamine maksmisele...',
  forgotPassword: 'Unustasid parooli?',
};

export default auth;
