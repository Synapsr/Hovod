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
  passwordHint: '{email} už má účet Hovod. Zadejte jeho heslo a připojte se.',
  passwordOf: 'Heslo pro {email}',
  wrongPassword: 'Nesprávné heslo k tomuto účtu.',
  otherAccount: 'Jste přihlášeni jako {current}. Přijetím se tento prohlížeč přihlásí jako {invited}.',
  loadFailed: 'Pozvánku se nepodařilo načíst. Zkontrolujte připojení a zkuste to znovu.',
};

export default invite;
