import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Meghívást kapott',
  joinOrg: 'Csatlakozás a Hovod rendszerében: {org}',
  invitedAs: 'Meghívott cím: {email}',
  accept: 'Meghívás elfogadása',
  accepting: 'Csatlakozás...',
  createAccountHint: 'Fiók létrehozásához válasszon nevet és jelszót.',
  signInHint: 'Már van Hovod-fiókja. Elfogadáskor a szervezet hozzáadódik a fiókhoz.',
  invalid: 'A meghívó érvénytelen vagy lejárt.',
  loading: 'Meghívó betöltése...',
  failedAccept: 'Nem sikerült elfogadni a meghívást',
  passwordHint: '{email} már rendelkezik Hovod-fiókkal. A csatlakozáshoz adja meg a fiók jelszavát.',
  passwordOf: '{email} jelszava',
  wrongPassword: 'Hibás jelszó ehhez a fiókhoz.',
  otherAccount: 'Jelenleg ezzel a fiókkal van bejelentkezve: {current}. Az elfogadással ez a böngésző ezzel a fiókkal jelentkezik be: {invited}.',
  loadFailed: 'A meghívót nem sikerült betölteni. Ellenőrizze a kapcsolatot, és próbálja újra.',
};

export default invite;
