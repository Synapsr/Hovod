import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Lähtesta parool',
  forgotBody: 'Sisesta oma e-posti aadress ja saadame lähtestuslingi.',
  sendLink: 'Saada lähtestuslink',
  sending: 'Saatmine...',
  sentTitle: 'Kontrolli oma postkasti',
  sentBody: 'Kui aadressil {email} on konto, saadame sinna lähtestuslingi.',
  noEmailTitle: 'E-posti saatmine pole serveris seadistatud',
  noEmailHint: 'Käsk kuvab ühekordse lingi, mis kehtib ühe tunni. Käitad Hovodit lähtekoodist? Kasuta käsku node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Vali uus parool',
  newPassword: 'Uus parool',
  confirmPassword: 'Kinnita parool',
  mismatch: 'Paroolid ei ühti.',
  updateCta: 'Muuda parooli',
  updating: 'Uuendamine...',
  doneTitle: 'Parool muudetud',
  doneBody: 'Nüüd saad uue parooliga sisse logida.',
  invalidToken: 'Lähtestuslink on vigane või aegunud.',
  backToSignIn: 'Tagasi sisselogimise juurde',
  noEmailBody: 'See server ei saa e-kirju saata, seega peab lähtestuslingi andma serveri haldur. Ta saab selle luua järgmise käsuga:',
  noEmailYourEmail: 'Sinu e-post (täidab käsu)',
  noEmailCommand: 'Käsk serveri haldurile',
  sentHelp: 'Mõne minuti pärast ikka midagi pole? Kontrolli rämpsposti kausta või proovi teist aadressi.',
  tryAnotherEmail: 'Kasuta teist e-posti aadressi',
  resetBody: 'Vali oma Hovod kontole uus parool.',
  requestNewLink: 'Küsi uus link',
};

export default password;
