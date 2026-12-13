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
  passwordHint: '{email} ma już konto Hovod. Wpisz hasło do tego konta, aby dołączyć.',
  passwordOf: 'Hasło do konta {email}',
  wrongPassword: 'Nieprawidłowe hasło do tego konta.',
  otherAccount: 'Bieżące konto: {current}. Po akceptacji ta przeglądarka zostanie zalogowana jako {invited}.',
  loadFailed: 'Nie udało się wczytać zaproszenia. Sprawdź połączenie i spróbuj ponownie.',
};

export default invite;
