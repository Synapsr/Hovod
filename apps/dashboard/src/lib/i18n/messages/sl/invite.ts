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
  passwordHint: '{email} že ima račun Hovod. Za pridružitev vnesite geslo tega računa.',
  passwordOf: 'Geslo za {email}',
  wrongPassword: 'Napačno geslo za ta račun.',
  otherAccount: 'Trenutni račun: {current}. Ob sprejemu bo ta brskalnik prijavljen z računom {invited}.',
  loadFailed: 'Povabila ni bilo mogoče naložiti. Preverite povezavo in poskusite znova.',
};

export default invite;
