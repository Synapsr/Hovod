import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Ați fost invitat',
  joinOrg: 'Alăturați-vă organizației {org} pe Hovod',
  invitedAs: 'Invitat ca {email}',
  accept: 'Acceptă invitația',
  accepting: 'Se alătură...',
  createAccountHint: 'Alegeți un nume și o parolă pentru a vă crea contul.',
  signInHint: 'Aveți deja un cont Hovod — acceptarea va adăuga această organizație la el.',
  invalid: 'Această invitație nu este validă sau a expirat.',
  loading: 'Se încarcă invitația...',
  failedAccept: 'Invitația nu a putut fi acceptată',
};

export default invite;
