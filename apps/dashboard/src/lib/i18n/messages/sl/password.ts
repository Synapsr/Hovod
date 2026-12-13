import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Ponastavite geslo',
  forgotBody: 'Vnesite svoj e-poštni naslov in poslali vam bomo povezavo za ponastavitev.',
  sendLink: 'Pošlji povezavo',
  sending: 'Pošiljanje...',
  sentTitle: 'Preverite svoj nabiralnik',
  sentBody: 'Če za {email} obstaja račun, je povezava za ponastavitev na poti.',
  noEmailTitle: 'E-pošta na tem strežniku ni nastavljena',
  noEmailHint: 'Ukaz izpiše enkratno povezavo, ki velja eno uro. Hovod poganjate iz izvorne kode? Uporabite node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Izberite novo geslo',
  newPassword: 'Novo geslo',
  confirmPassword: 'Potrdite geslo',
  mismatch: 'Gesli se ne ujemata.',
  updateCta: 'Posodobi geslo',
  updating: 'Posodabljanje...',
  doneTitle: 'Geslo posodobljeno',
  doneBody: 'Zdaj se lahko prijavite z novim geslom.',
  invalidToken: 'Ta povezava za ponastavitev ni veljavna ali je potekla.',
  backToSignIn: 'Nazaj na prijavo',
  noEmailBody: 'Ta strežnik ne more pošiljati e-pošte, zato mora povezavo za ponastavitev zagotoviti njegov skrbnik. Ustvari jo lahko s tem ukazom:',
  noEmailYourEmail: 'Vaš e-poštni naslov (vstavi se v ukaz)',
  noEmailCommand: 'Ukaz za skrbnika strežnika',
  sentHelp: 'Po nekaj minutah ni ničesar? Preverite mapo z neželeno pošto ali poskusite drug naslov.',
  tryAnotherEmail: 'Uporabi drug e-poštni naslov',
  resetBody: 'Izberite novo geslo za svoj račun Hovod.',
  requestNewLink: 'Zahtevaj novo povezavo',
};

export default password;
