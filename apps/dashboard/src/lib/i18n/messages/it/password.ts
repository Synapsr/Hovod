import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Reimposta la password',
  forgotBody: 'Inserisci il tuo indirizzo email e ti invieremo un link di reimpostazione.',
  sendLink: 'Invia link di reimpostazione',
  sending: 'Invio...',
  sentTitle: 'Controlla la posta',
  sentBody: 'Se esiste un account per {email}, un link di reimpostazione è in arrivo.',
  noEmailTitle: "L'email non è configurata su questo server",
  noEmailHint: 'Un amministratore può generare un link di reimpostazione monouso dal server con: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Scegli una nuova password',
  newPassword: 'Nuova password',
  confirmPassword: 'Conferma password',
  mismatch: 'Le due password non coincidono.',
  updateCta: 'Aggiorna password',
  updating: 'Aggiornamento...',
  doneTitle: 'Password aggiornata',
  doneBody: 'Ora puoi accedere con la nuova password.',
  invalidToken: 'Questo link di reimpostazione non è valido o è scaduto.',
  backToSignIn: "Torna all'accesso",
};

export default password;
