import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Hai ricevuto un invito',
  joinOrg: 'Unisciti a {org} su Hovod',
  invitedAs: 'Invitato come {email}',
  accept: 'Accetta invito',
  accepting: 'Adesione in corso...',
  createAccountHint: 'Scegli un nome e una password per creare il tuo account.',
  signInHint: 'Hai già un account Hovod: accettando, questa organizzazione verrà aggiunta.',
  invalid: 'Questo invito non è valido o è scaduto.',
  loading: "Caricamento dell'invito...",
  failedAccept: "Impossibile accettare l'invito",
};

export default invite;
