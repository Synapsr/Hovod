import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Atiestatīt paroli',
  forgotBody: 'Ievadiet e-pasta adresi, un mēs nosūtīsim atiestatīšanas saiti.',
  sendLink: 'Sūtīt atiestatīšanas saiti',
  sending: 'Sūta...',
  sentTitle: 'Pārbaudiet iesūtni',
  sentBody: 'Ja adresei {email} ir konts, uz to tiks nosūtīta atiestatīšanas saite.',
  noEmailTitle: 'Šajā serverī e-pasts nav konfigurēts',
  noEmailHint: 'Administrators serverī var parādīt vienreizēju atiestatīšanas saiti ar komandu: node apps/api/dist/cli.js reset-password <email>',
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
};

export default password;
