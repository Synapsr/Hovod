import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Jelszó visszaállítása',
  forgotBody: 'Adja meg e-mail-címét, és elküldjük a visszaállító hivatkozást.',
  sendLink: 'Visszaállító hivatkozás küldése',
  sending: 'Küldés...',
  sentTitle: 'Ellenőrizze postaládáját',
  sentBody: 'Ha ehhez a címhez tartozik fiók, úton van a visszaállító hivatkozás: {email}.',
  noEmailTitle: 'Ezen a szerveren nincs beállítva az e-mail-küldés',
  noEmailHint: 'A parancs egy óráig érvényes, egyszer használható hivatkozást ír ki. Forráskódból futtatja a Hovodot? Használja ezt: node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Ez a szerver nem tud e-mailt küldeni, ezért a visszaállító hivatkozást a rendszergazdától kell megkapnia. Ő ezzel a paranccsal hozhatja létre:',
  noEmailYourEmail: 'Az Ön e-mail-címe (kitölti a parancsot)',
  noEmailCommand: 'Parancs a szerver rendszergazdájának',
  sentHelp: 'Néhány perc után sem érkezett semmi? Nézze meg a levélszemét mappát, vagy próbáljon másik címet.',
  tryAnotherEmail: 'Másik e-mail-cím használata',
  resetBody: 'Adjon meg új jelszót a Hovod-fiókjához.',
  requestNewLink: 'Új hivatkozás kérése',
};

export default password;
