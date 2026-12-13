import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Jelszó visszaállítása',
  forgotBody: 'Adja meg e-mail-címét, és elküldjük a visszaállító hivatkozást.',
  sendLink: 'Visszaállító hivatkozás küldése',
  sending: 'Küldés...',
  sentTitle: 'Ellenőrizze postaládáját',
  sentBody: 'Ha ehhez a címhez tartozik fiók, úton van a visszaállító hivatkozás: {email}.',
  noEmailTitle: 'Ezen a szerveren nincs beállítva az e-mail-küldés',
  noEmailHint: 'A rendszergazda egyszer használható visszaállító hivatkozást írathat ki a szerveren ezzel a paranccsal: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Válasszon új jelszót',
  newPassword: 'Új jelszó',
  confirmPassword: 'Jelszó megerősítése',
  mismatch: 'A jelszavak nem egyeznek.',
  updateCta: 'Jelszó módosítása',
  updating: 'Frissítés...',
  doneTitle: 'Jelszó módosítva',
  doneBody: 'Mostantól az új jelszóval jelentkezhet be.',
  invalidToken: 'A visszaállító hivatkozás érvénytelen vagy lejárt.',
  backToSignIn: 'Vissza a bejelentkezéshez',
};

export default password;
