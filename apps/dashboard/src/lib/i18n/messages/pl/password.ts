import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Zresetuj hasło',
  forgotBody: 'Wpisz adres e-mail, a wyślemy Ci link do zresetowania hasła.',
  sendLink: 'Wyślij link resetujący',
  sending: 'Wysyłanie...',
  sentTitle: 'Sprawdź skrzynkę odbiorczą',
  sentBody: 'Jeśli dla adresu {email} istnieje konto, link resetujący jest już w drodze.',
  noEmailTitle: 'Poczta e-mail nie jest skonfigurowana na tym serwerze',
  noEmailHint: 'Polecenie wyświetla jednorazowy link ważny przez godzinę. Uruchamiasz Hovod ze źródeł? Użyj node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Wybierz nowe hasło',
  newPassword: 'Nowe hasło',
  confirmPassword: 'Potwierdź hasło',
  mismatch: 'Oba hasła nie są takie same.',
  updateCta: 'Zaktualizuj hasło',
  updating: 'Aktualizowanie...',
  doneTitle: 'Hasło zaktualizowane',
  doneBody: 'Możesz teraz zalogować się przy użyciu nowego hasła.',
  invalidToken: 'Ten link resetujący jest nieprawidłowy lub wygasł.',
  backToSignIn: 'Wróć do logowania',
  noEmailBody: 'Ten serwer nie może wysyłać e-maili, więc link resetujący musi przekazać jego administrator. Może go utworzyć tym poleceniem:',
  noEmailYourEmail: 'Twój e-mail (uzupełnia polecenie)',
  noEmailCommand: 'Polecenie dla administratora serwera',
  sentHelp: 'Nic nie dotarło po kilku minutach? Sprawdź folder spamu lub spróbuj innego adresu.',
  tryAnotherEmail: 'Użyj innego adresu e-mail',
  resetBody: 'Wybierz nowe hasło do konta Hovod.',
  requestNewLink: 'Poproś o nowy link',
};

export default password;
