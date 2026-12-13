import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Accedi',
  signUp: 'Registrati',
  createAccount: 'Crea account',
  createYourAccount: 'Crea il tuo account',
  signingIn: 'Accesso in corso...',
  creatingAccount: "Creazione dell'account...",
  enterCredentials: 'Inserisci le tue credenziali per continuare',
  startManaging: 'Inizia a gestire i tuoi video',
  name: 'Nome',
  yourName: 'Il tuo nome',
  email: 'Email',
  emailPlaceholder: 'tu@esempio.com',
  password: 'Password',
  yourPassword: 'La tua password',
  minChars: 'Min. 8 caratteri',
  noAccount: 'Non hai un account?',
  haveAccount: 'Hai già un account?',
  orgName: "Nome dell'organizzazione",
  orgNamePlaceholder: 'Acme S.r.l.',
  signupCloudSubtitle: 'Crea il tuo account e scegli un piano. Verrai reindirizzato al nostro fornitore di pagamento per completare.',
  continueToPayment: 'Procedi al pagamento',
  redirectingToPayment: 'Reindirizzamento al pagamento...',
  forgotPassword: 'Password dimenticata?',
};

export default auth;
