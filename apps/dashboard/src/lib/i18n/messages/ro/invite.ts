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
  passwordHint: '{email} are deja un cont Hovod. Introduceți parola acestui cont pentru a vă alătura.',
  passwordOf: 'Parola pentru {email}',
  wrongPassword: 'Parolă incorectă pentru acest cont.',
  otherAccount: 'Contul conectat acum: {current}. Dacă acceptați, acest browser va fi conectat cu contul {invited}.',
  loadFailed: 'Invitația nu a putut fi încărcată. Verificați conexiunea și încercați din nou.',
};

export default invite;
