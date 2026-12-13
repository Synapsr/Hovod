import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Zresetuj hasło',
  forgotBody: 'Wpisz adres e-mail, a wyślemy Ci link do zresetowania hasła.',
  sendLink: 'Wyślij link resetujący',
  sending: 'Wysyłanie...',
  sentTitle: 'Sprawdź skrzynkę odbiorczą',
  sentBody: 'Jeśli dla adresu {email} istnieje konto, link resetujący jest już w drodze.',
  noEmailTitle: 'Poczta e-mail nie jest skonfigurowana na tym serwerze',
  noEmailHint: 'Administrator może wygenerować jednorazowy link resetujący na serwerze poleceniem: node apps/api/dist/cli.js reset-password <email>',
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
};

export default password;
