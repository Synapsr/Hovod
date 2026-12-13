import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Irrisettja l-password',
  forgotBody: 'Daħħal l-indirizz elettroniku u nibagħtulek link biex tirrisettja l-password.',
  sendLink: 'Ibgħat link għar-risettjar',
  sending: 'Qed jintbagħat...',
  sentTitle: 'Iċċekkja l-posta tiegħek',
  sentBody: 'Jekk hemm kont għal {email}, se tirċievi link biex tirrisettja l-password.',
  noEmailTitle: 'L-email mhix issettjata fuq dan is-server',
  noEmailHint: 'Amministratur jista’ juri link ta’ risettjar għal darba waħda mis-server bil-kmand: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Agħżel password ġdida',
  newPassword: 'Password ġdida',
  confirmPassword: 'Ikkonferma l-password',
  mismatch: 'Il-passwords ma jaqblux.',
  updateCta: 'Ibdel il-password',
  updating: 'Qed tiġi aġġornata...',
  doneTitle: 'Il-password inbidlet',
  doneBody: 'Issa tista’ tidħol bil-password il-ġdida.',
  invalidToken: 'Il-link għar-risettjar mhix valida jew skadiet.',
  backToSignIn: 'Lura għal-login',
};

export default password;
