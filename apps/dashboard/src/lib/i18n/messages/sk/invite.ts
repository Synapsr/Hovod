import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Dostali ste pozvánku',
  joinOrg: 'Pripojiť sa k {org} na Hovod',
  invitedAs: 'Pozvánka pre {email}',
  accept: 'Prijať pozvánku',
  accepting: 'Pripája sa...',
  createAccountHint: 'Zvoľte meno a heslo na vytvorenie účtu.',
  signInHint: 'Účet Hovod už máte — prijatím pozvánky k nemu pridáte túto organizáciu.',
  invalid: 'Táto pozvánka je neplatná alebo jej platnosť vypršala.',
  loading: 'Načítava sa pozvánka...',
  failedAccept: 'Nepodarilo sa prijať pozvánku',
};

export default invite;
