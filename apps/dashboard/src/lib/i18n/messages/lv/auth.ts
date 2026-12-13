import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Pierakstīties',
  signUp: 'Reģistrēties',
  createAccount: 'Izveidot kontu',
  createYourAccount: 'Izveidojiet kontu',
  signingIn: 'Notiek pierakstīšanās...',
  creatingAccount: 'Izveido kontu...',
  enterCredentials: 'Lai turpinātu, ievadiet pieteikšanās datus',
  startManaging: 'Sāciet pārvaldīt savus video',
  name: 'Vārds',
  yourName: 'Jūsu vārds',
  email: 'E-pasts',
  emailPlaceholder: 'you@example.com',
  password: 'Parole',
  yourPassword: 'Jūsu parole',
  minChars: 'Vismaz 8 rakstzīmes',
  noAccount: 'Vēl nav konta?',
  haveAccount: 'Jau ir konts?',
  orgName: 'Organizācijas nosaukums',
  orgNamePlaceholder: 'Acme Inc.',
  signupCloudSubtitle: 'Izveidojiet kontu un izvēlieties plānu. Lai pabeigtu, novirzīsim jūs pie maksājumu pakalpojumu sniedzēja.',
  continueToPayment: 'Turpināt maksājumu',
  redirectingToPayment: 'Novirza uz maksājumu...',
  forgotPassword: 'Aizmirsāt paroli?',
};

export default auth;
