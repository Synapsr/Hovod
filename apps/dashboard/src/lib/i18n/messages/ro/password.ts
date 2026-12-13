import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Resetați parola',
  forgotBody: 'Introduceți adresa de e-mail și vă vom trimite un link de resetare.',
  sendLink: 'Trimite link de resetare',
  sending: 'Se trimite...',
  sentTitle: 'Verificați căsuța de e-mail',
  sentBody: 'Dacă există un cont pentru {email}, un link de resetare este pe drum.',
  noEmailTitle: 'E-mailul nu este configurat pe acest server',
  noEmailHint: 'Un administrator poate genera un link unic de resetare de pe server cu: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Alegeți o parolă nouă',
  newPassword: 'Parolă nouă',
  confirmPassword: 'Confirmă parola',
  mismatch: 'Cele două parole nu coincid.',
  updateCta: 'Actualizează parola',
  updating: 'Se actualizează...',
  doneTitle: 'Parolă actualizată',
  doneBody: 'Vă puteți autentifica acum cu noua parolă.',
  invalidToken: 'Acest link de resetare nu este valid sau a expirat.',
  backToSignIn: 'Înapoi la autentificare',
};

export default password;
