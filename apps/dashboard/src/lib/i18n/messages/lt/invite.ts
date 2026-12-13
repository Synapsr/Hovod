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
};

export default invite;
