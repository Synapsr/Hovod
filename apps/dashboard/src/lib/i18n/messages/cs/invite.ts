import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Obdrželi jste pozvánku',
  joinOrg: 'Připojit se k {org} na Hovod',
  invitedAs: 'Pozvánka pro {email}',
  accept: 'Přijmout pozvánku',
  accepting: 'Připojování...',
  createAccountHint: 'Zvolte jméno a heslo pro vytvoření účtu.',
  signInHint: 'Účet Hovod již máte — přijetím pozvánky k němu přidáte tuto organizaci.',
  invalid: 'Tato pozvánka je neplatná nebo vypršela.',
  loading: 'Načítání pozvánky...',
  failedAccept: 'Nepodařilo se přijmout pozvánku',
};

export default invite;
