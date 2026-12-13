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
};

export default invite;
