import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Autentificare',
  signUp: 'Înregistrare',
  createAccount: 'Creează cont',
  createYourAccount: 'Creați-vă contul',
  signingIn: 'Se autentifică...',
  creatingAccount: 'Se creează contul...',
  enterCredentials: 'Introduceți datele de autentificare pentru a continua',
  startManaging: 'Începeți să vă gestionați videoclipurile',
  name: 'Nume',
  yourName: 'Numele dvs.',
  email: 'E-mail',
  emailPlaceholder: 'dvs@exemplu.ro',
  password: 'Parolă',
  yourPassword: 'Parola dvs.',
  minChars: 'Min. 8 caractere',
  noAccount: 'Nu aveți cont?',
  haveAccount: 'Aveți deja un cont?',
  orgName: 'Numele organizației',
  orgNamePlaceholder: 'Acme SRL',
  signupCloudSubtitle: 'Creați-vă contul și alegeți un plan. Veți fi redirecționat către procesatorul nostru de plăți pentru finalizare.',
  continueToPayment: 'Continuă spre plată',
  redirectingToPayment: 'Se redirecționează spre plată...',
  forgotPassword: 'Ați uitat parola?',
};

export default auth;
