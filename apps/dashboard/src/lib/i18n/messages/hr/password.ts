import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Ponovno postavite lozinku',
  forgotBody: 'Unesite svoju adresu e-pošte i poslat ćemo vam poveznicu za ponovno postavljanje.',
  sendLink: 'Pošalji poveznicu',
  sending: 'Slanje...',
  sentTitle: 'Provjerite svoju pristiglu poštu',
  sentBody: 'Ako račun za {email} postoji, poveznica za ponovno postavljanje je na putu.',
  noEmailTitle: 'E-pošta nije konfigurirana na ovom poslužitelju',
  noEmailHint: 'Naredba ispisuje jednokratnu poveznicu koja vrijedi jedan sat. Pokrećete Hovod iz izvornog koda? Upotrijebite node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Odaberite novu lozinku',
  newPassword: 'Nova lozinka',
  confirmPassword: 'Potvrdite lozinku',
  mismatch: 'Lozinke se ne podudaraju.',
  updateCta: 'Ažuriraj lozinku',
  updating: 'Ažuriranje...',
  doneTitle: 'Lozinka ažurirana',
  doneBody: 'Sada se možete prijaviti s novom lozinkom.',
  invalidToken: 'Ova poveznica za ponovno postavljanje nije valjana ili je istekla.',
  backToSignIn: 'Natrag na prijavu',
  noEmailBody: 'Ovaj poslužitelj ne može slati e-poštu pa poveznicu za ponovno postavljanje mora dati njegov administrator. Može je stvoriti ovom naredbom:',
  noEmailYourEmail: 'Vaša e-pošta (upisuje se u naredbu)',
  noEmailCommand: 'Naredba za administratora poslužitelja',
  sentHelp: 'Ništa nije stiglo nakon nekoliko minuta? Provjerite mapu neželjene pošte ili pokušajte s drugom adresom.',
  tryAnotherEmail: 'Upotrijebi drugu adresu e-pošte',
  resetBody: 'Odaberite novu lozinku za svoj Hovod račun.',
  requestNewLink: 'Zatraži novu poveznicu',
};

export default password;
