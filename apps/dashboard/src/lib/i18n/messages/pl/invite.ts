import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Otrzymano zaproszenie',
  joinOrg: 'Dołącz do {org} w Hovod',
  invitedAs: 'Zaproszono jako {email}',
  accept: 'Zaakceptuj zaproszenie',
  accepting: 'Dołączanie...',
  createAccountHint: 'Podaj imię i hasło, aby utworzyć konto.',
  signInHint: 'Masz już konto Hovod — akceptacja doda do niego tę organizację.',
  invalid: 'To zaproszenie jest nieprawidłowe lub wygasło.',
  loading: 'Wczytywanie zaproszenia...',
  failedAccept: 'Nie udało się zaakceptować zaproszenia',
};

export default invite;
