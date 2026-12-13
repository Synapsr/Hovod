import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Irċevejt stedina',
  joinOrg: 'Ingħaqad ma’ {org} fuq Hovod',
  invitedAs: 'Stedina għal {email}',
  accept: 'Aċċetta l-istedina',
  accepting: 'Qed tingħaqad...',
  createAccountHint: 'Agħżel isem u password biex toħloq kont.',
  signInHint: 'Diġà għandek kont Hovod. Jekk taċċetta, l-organizzazzjoni tiżdied miegħu.',
  invalid: 'L-istedina mhix valida jew skadiet.',
  loading: 'Qed titgħabba l-istedina...',
  failedAccept: 'L-istedina ma setgħetx tiġi aċċettata',
  passwordHint: '{email} diġà għandu kont Hovod. Daħħal il-password ta’ dak il-kont biex tingħaqad.',
  passwordOf: 'Password għal {email}',
  wrongPassword: 'Password ħażina għal dan il-kont.',
  otherAccount: 'Int dħalt bħala {current}. Jekk taċċetta, dan il-browser jidħol bħala {invited}.',
  loadFailed: 'L-istedina ma setgħetx titgħabba. Iċċekkja l-konnessjoni u erġa’ pprova.',
};

export default invite;
