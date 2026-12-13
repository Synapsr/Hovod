import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Saņēmāt uzaicinājumu',
  joinOrg: 'Pievienojieties organizācijai “{org}” platformā Hovod',
  invitedAs: 'Uzaicinājums uz {email}',
  accept: 'Pieņemt uzaicinājumu',
  accepting: 'Pievienojas...',
  createAccountHint: 'Lai izveidotu kontu, izvēlieties vārdu un paroli.',
  signInHint: 'Jums jau ir Hovod konts. Pieņemot uzaicinājumu, organizācija tiks pievienota šim kontam.',
  invalid: 'Uzaicinājums nav derīgs vai ir beidzies tā termiņš.',
  loading: 'Ielādē uzaicinājumu...',
  failedAccept: 'Neizdevās pieņemt uzaicinājumu',
};

export default invite;
