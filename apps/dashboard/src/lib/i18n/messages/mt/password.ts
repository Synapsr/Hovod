import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Irrisettja l-password',
  forgotBody: 'Daħħal l-indirizz elettroniku u nibagħtulek link biex tirrisettja l-password.',
  sendLink: 'Ibgħat link għar-risettjar',
  sending: 'Qed jintbagħat...',
  sentTitle: 'Iċċekkja l-posta tiegħek',
  sentBody: 'Jekk hemm kont għal {email}, se tirċievi link biex tirrisettja l-password.',
  noEmailTitle: 'L-email mhix issettjata fuq dan is-server',
  noEmailHint: 'Il-kmand juri link ta’ darba waħda li tibqa’ valida għal siegħa. Qed tħaddem Hovod mis-sors? Uża node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Dan is-server ma jistax jibgħat emails, għalhekk il-link biex tirrisettja trid tiġi mill-amministratur tiegħu, li jista’ joħloqha b’dan il-kmand:',
  noEmailYourEmail: 'L-email tiegħek (timla l-kmand)',
  noEmailCommand: 'Kmand għall-amministratur tas-server',
  sentHelp: 'Xejn wara ftit minuti? Iċċekkja l-folder tal-ispam jew ipprova indirizz ieħor.',
  tryAnotherEmail: 'Uża email oħra',
  resetBody: 'Agħżel password ġdida għall-kont Hovod tiegħek.',
  requestNewLink: 'Itlob link ġdida',
};

export default password;
