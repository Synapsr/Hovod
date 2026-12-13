import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Resetați parola',
  forgotBody: 'Introduceți adresa de e-mail și vă vom trimite un link de resetare.',
  sendLink: 'Trimite link de resetare',
  sending: 'Se trimite...',
  sentTitle: 'Verificați căsuța de e-mail',
  sentBody: 'Dacă există un cont pentru {email}, un link de resetare este pe drum.',
  noEmailTitle: 'E-mailul nu este configurat pe acest server',
  noEmailHint: 'Comanda afișează un link unic valabil o oră. Rulați Hovod din codul sursă? Folosiți node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Acest server nu poate trimite e-mailuri, așa că linkul de resetare trebuie să vină de la administratorul său, care îl poate crea cu această comandă:',
  noEmailYourEmail: 'E-mailul dvs. (completează comanda)',
  noEmailCommand: 'Comandă pentru administratorul serverului',
  sentHelp: 'Nimic după câteva minute? Verificați dosarul de spam sau încercați altă adresă.',
  tryAnotherEmail: 'Folosește alt e-mail',
  resetBody: 'Alegeți o parolă nouă pentru contul dvs. Hovod.',
  requestNewLink: 'Solicită un link nou',
};

export default password;
