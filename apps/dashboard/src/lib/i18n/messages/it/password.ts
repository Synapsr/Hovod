import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Reimposta la password',
  forgotBody: 'Inserisci il tuo indirizzo email e ti invieremo un link di reimpostazione.',
  sendLink: 'Invia link di reimpostazione',
  sending: 'Invio...',
  sentTitle: 'Controlla la posta',
  sentBody: 'Se esiste un account per {email}, un link di reimpostazione è in arrivo.',
  noEmailTitle: "L'email non è configurata su questo server",
  noEmailHint: "Il comando stampa un link monouso valido per un'ora. Esegui Hovod dai sorgenti? Usa node apps/api/dist/cli.js reset-password <email>.",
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
  noEmailBody: 'Questo server non può inviare email, quindi il link di reimpostazione deve arrivare dal suo amministratore, che può crearlo con questo comando:',
  noEmailYourEmail: 'La tua email (completa il comando)',
  noEmailCommand: "Comando per l'amministratore del server",
  sentHelp: 'Nulla dopo qualche minuto? Controlla la cartella spam o prova un altro indirizzo.',
  tryAnotherEmail: "Usa un'altra email",
  resetBody: 'Scegli una nuova password per il tuo account Hovod.',
  requestNewLink: 'Richiedi un nuovo link',
};

export default password;
