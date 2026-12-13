import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Obnoviť heslo',
  forgotBody: 'Zadajte svoju e-mailovú adresu a pošleme vám odkaz na obnovenie hesla.',
  sendLink: 'Odoslať odkaz',
  sending: 'Odosiela sa...',
  sentTitle: 'Skontrolujte svoju e-mailovú schránku',
  sentBody: 'Ak pre adresu {email} existuje účet, odkaz na obnovenie je na ceste.',
  noEmailTitle: 'E-mail nie je na tomto serveri nakonfigurovaný',
  noEmailHint: 'Správca môže zo servera vypísať jednorazový odkaz na obnovenie príkazom: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Zvoľte nové heslo',
  newPassword: 'Nové heslo',
  confirmPassword: 'Potvrdiť heslo',
  mismatch: 'Heslá sa nezhodujú.',
  updateCta: 'Aktualizovať heslo',
  updating: 'Aktualizuje sa...',
  doneTitle: 'Heslo aktualizované',
  doneBody: 'Teraz sa môžete prihlásiť pomocou nového hesla.',
  invalidToken: 'Tento odkaz na obnovenie je neplatný alebo jeho platnosť vypršala.',
  backToSignIn: 'Späť na prihlásenie',
};

export default password;
