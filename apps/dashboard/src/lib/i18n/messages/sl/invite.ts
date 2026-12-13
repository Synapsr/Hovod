import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Prejeli ste povabilo',
  joinOrg: 'Pridružite se organizaciji {org} v Hovod',
  invitedAs: 'Povabljeni kot {email}',
  accept: 'Sprejmi povabilo',
  accepting: 'Pridruževanje...',
  createAccountHint: 'Izberite ime in geslo, da ustvarite račun.',
  signInHint: 'Račun Hovod že imate — s sprejemom boste k njemu dodali to organizacijo.',
  invalid: 'To povabilo ni veljavno ali je poteklo.',
  loading: 'Nalaganje povabila...',
  failedAccept: 'Povabila ni bilo mogoče sprejeti',
};

export default invite;
