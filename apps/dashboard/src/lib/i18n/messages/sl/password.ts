import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Ponastavite geslo',
  forgotBody: 'Vnesite svoj e-poštni naslov in poslali vam bomo povezavo za ponastavitev.',
  sendLink: 'Pošlji povezavo',
  sending: 'Pošiljanje...',
  sentTitle: 'Preverite svoj nabiralnik',
  sentBody: 'Če za {email} obstaja račun, je povezava za ponastavitev na poti.',
  noEmailTitle: 'E-pošta na tem strežniku ni nastavljena',
  noEmailHint: 'Skrbnik lahko na strežniku izpiše enkratno povezavo za ponastavitev z ukazom: node apps/api/dist/cli.js reset-password <email>',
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
};

export default password;
