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
};

export default invite;
