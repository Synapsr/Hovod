import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Sínigh isteach',
  signUp: 'Cláraigh',
  createAccount: 'Cruthaigh cuntas',
  createYourAccount: 'Cruthaigh do chuntas',
  signingIn: 'Á shíniú isteach...',
  creatingAccount: 'Cuntas á chruthú...',
  enterCredentials: 'Cuir isteach do shonraí sínithe isteach chun leanúint ar aghaidh',
  startManaging: 'Tosaigh ag bainistiú d’fhíseán',
  name: 'Ainm',
  yourName: 'D’ainm',
  email: 'Ríomhphost',
  emailPlaceholder: 'you@example.com',
  password: 'Pasfhocal',
  yourPassword: 'Do phasfhocal',
  minChars: '8 gcarachtar ar a laghad',
  noAccount: 'Nach bhfuil cuntas agat?',
  haveAccount: 'An bhfuil cuntas agat cheana?',
  orgName: 'Ainm na heagraíochta',
  orgNamePlaceholder: 'Acme Inc.',
  signupCloudSubtitle: 'Cruthaigh do chuntas agus roghnaigh plean. Seolfar thú chuig ár soláthraí íocaíochta chun críochnú.',
  continueToPayment: 'Ar aghaidh chuig an íocaíocht',
  redirectingToPayment: 'Á atreorú chuig an íocaíocht...',
  forgotPassword: 'Pasfhocal dearmadta?',
};

export default auth;
