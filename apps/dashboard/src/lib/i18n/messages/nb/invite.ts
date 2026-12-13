import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Du er invitert',
  joinOrg: 'Bli med i {org} på Hovod',
  invitedAs: 'Invitert som {email}',
  accept: 'Godta invitasjonen',
  accepting: 'Blir med...',
  createAccountHint: 'Velg et navn og et passord for å opprette kontoen din.',
  signInHint: 'Du har allerede en Hovod-konto – når du godtar, legges denne organisasjonen til i den.',
  invalid: 'Denne invitasjonen er ugyldig eller utløpt.',
  loading: 'Laster inn invitasjonen...',
  failedAccept: 'Kunne ikke godta invitasjonen',
  passwordHint: '{email} har allerede en Hovod-konto. Skriv inn passordet til kontoen for å bli med.',
  passwordOf: 'Passord for {email}',
  wrongPassword: 'Feil passord for denne kontoen.',
  otherAccount: 'Du er logget inn som {current}. Hvis du godtar, logges denne nettleseren inn som {invited}.',
  loadFailed: 'Kunne ikke laste invitasjonen. Sjekk tilkoblingen og prøv igjen.',
};

export default invite;
