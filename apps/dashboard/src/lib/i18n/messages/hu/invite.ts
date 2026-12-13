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
};

export default invite;
