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
  passwordHint: '{email} har allerede en Hovod-konto. Angiv kontoens adgangskode for at deltage.',
  passwordOf: 'Adgangskode til {email}',
  wrongPassword: 'Forkert adgangskode til denne konto.',
  otherAccount: 'Du er logget ind som {current}. Hvis du accepterer, logges denne browser ind som {invited}.',
  loadFailed: 'Invitationen kunne ikke indlæses. Tjek din forbindelse, og prøv igen.',
};

export default invite;
