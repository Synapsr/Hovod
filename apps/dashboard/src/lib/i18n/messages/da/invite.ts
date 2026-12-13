import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Du er blevet inviteret',
  joinOrg: 'Bliv en del af {org} på Hovod',
  invitedAs: 'Inviteret som {email}',
  accept: 'Acceptér invitation',
  accepting: 'Tilslutter...',
  createAccountHint: 'Vælg et navn og en adgangskode for at oprette din konto.',
  signInHint: 'Du har allerede en Hovod-konto – når du accepterer, føjes organisationen til den.',
  invalid: 'Invitationen er ugyldig eller udløbet.',
  loading: 'Indlæser invitation...',
  failedAccept: 'Invitationen kunne ikke accepteres',
};

export default invite;
