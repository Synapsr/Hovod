import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Ponovno postavite lozinku',
  forgotBody: 'Unesite svoju adresu e-pošte i poslat ćemo vam poveznicu za ponovno postavljanje.',
  sendLink: 'Pošalji poveznicu',
  sending: 'Slanje...',
  sentTitle: 'Provjerite svoju pristiglu poštu',
  sentBody: 'Ako račun za {email} postoji, poveznica za ponovno postavljanje je na putu.',
  noEmailTitle: 'E-pošta nije konfigurirana na ovom poslužitelju',
  noEmailHint: 'Administrator može na poslužitelju ispisati jednokratnu poveznicu za ponovno postavljanje naredbom: node apps/api/dist/cli.js reset-password <email>',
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
};

export default password;
