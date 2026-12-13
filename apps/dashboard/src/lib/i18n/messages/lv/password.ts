import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Atiestatīt paroli',
  forgotBody: 'Ievadiet e-pasta adresi, un mēs nosūtīsim atiestatīšanas saiti.',
  sendLink: 'Sūtīt atiestatīšanas saiti',
  sending: 'Sūta...',
  sentTitle: 'Pārbaudiet iesūtni',
  sentBody: 'Ja adresei {email} ir konts, uz to tiks nosūtīta atiestatīšanas saite.',
  noEmailTitle: 'Šajā serverī e-pasts nav konfigurēts',
  noEmailHint: 'Komanda parāda vienreizēju saiti, kas derīga vienu stundu. Palaižat Hovod no pirmkoda? Izmantojiet node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Izvēlieties jaunu paroli',
  newPassword: 'Jaunā parole',
  confirmPassword: 'Apstipriniet paroli',
  mismatch: 'Paroles nesakrīt.',
  updateCta: 'Mainīt paroli',
  updating: 'Atjaunina...',
  doneTitle: 'Parole mainīta',
  doneBody: 'Tagad varat pierakstīties ar jauno paroli.',
  invalidToken: 'Atiestatīšanas saite nav derīga vai ir beidzies tās termiņš.',
  backToSignIn: 'Atpakaļ uz pierakstīšanos',
  noEmailBody: 'Šis serveris nevar sūtīt e-pastus, tāpēc atiestatīšanas saite jāsaņem no tā administratora. Administrators to var izveidot ar šo komandu:',
  noEmailYourEmail: 'Jūsu e-pasts (tiek ievietots komandā)',
  noEmailCommand: 'Komanda servera administratoram',
  sentHelp: 'Pēc dažām minūtēm nekas nav pienācis? Pārbaudiet surogātpasta mapi vai izmēģiniet citu adresi.',
  tryAnotherEmail: 'Izmantot citu e-pastu',
  resetBody: 'Izvēlieties jaunu paroli savam Hovod kontam.',
  requestNewLink: 'Pieprasīt jaunu saiti',
};

export default password;
