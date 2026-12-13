import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Gavote kvietimą',
  joinOrg: 'Prisijunkite prie „{org}“ platformoje Hovod',
  invitedAs: 'Kvietimas adresu {email}',
  accept: 'Priimti kvietimą',
  accepting: 'Jungiamasi...',
  createAccountHint: 'Paskyrai sukurti pasirinkite vardą ir slaptažodį.',
  signInHint: 'Jau turite Hovod paskyrą. Priėmus kvietimą ši organizacija bus pridėta prie jos.',
  invalid: 'Kvietimas netinkamas arba nebegalioja.',
  loading: 'Įkeliamas kvietimas...',
  failedAccept: 'Nepavyko priimti kvietimo',
  passwordHint: '{email} jau turi Hovod paskyrą. Norėdami prisijungti, įveskite tos paskyros slaptažodį.',
  passwordOf: '{email} slaptažodis',
  wrongPassword: 'Neteisingas šios paskyros slaptažodis.',
  otherAccount: 'Esate prisijungę kaip {current}. Priėmus kvietimą, ši naršyklė bus prijungta kaip {invited}.',
  loadFailed: 'Nepavyko įkelti kvietimo. Patikrinkite ryšį ir bandykite dar kartą.',
};

export default invite;
