import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Lähtesta parool',
  forgotBody: 'Sisesta oma e-posti aadress ja saadame lähtestuslingi.',
  sendLink: 'Saada lähtestuslink',
  sending: 'Saatmine...',
  sentTitle: 'Kontrolli oma postkasti',
  sentBody: 'Kui aadressil {email} on konto, saadame sinna lähtestuslingi.',
  noEmailTitle: 'E-posti saatmine pole serveris seadistatud',
  noEmailHint: 'Haldur saab serveris ühekordse lähtestuslingi kuvada käsuga: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Vali uus parool',
  newPassword: 'Uus parool',
  confirmPassword: 'Kinnita parool',
  mismatch: 'Paroolid ei ühti.',
  updateCta: 'Muuda parooli',
  updating: 'Uuendamine...',
  doneTitle: 'Parool muudetud',
  doneBody: 'Nüüd saad uue parooliga sisse logida.',
  invalidToken: 'Lähtestuslink on vigane või aegunud.',
  backToSignIn: 'Tagasi sisselogimise juurde',
};

export default password;
