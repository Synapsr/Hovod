import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Atkurti slaptažodį',
  forgotBody: 'Įveskite el. pašto adresą ir atsiųsime atkūrimo nuorodą.',
  sendLink: 'Siųsti atkūrimo nuorodą',
  sending: 'Siunčiama...',
  sentTitle: 'Patikrinkite el. paštą',
  sentBody: 'Jei paskyra adresu {email} yra, išsiųsime atkūrimo nuorodą.',
  noEmailTitle: 'Šiame serveryje el. paštas nesukonfigūruotas',
  noEmailHint: 'Administratorius gali serveryje parodyti vienkartinę atkūrimo nuorodą naudodamas komandą: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Pasirinkite naują slaptažodį',
  newPassword: 'Naujas slaptažodis',
  confirmPassword: 'Patvirtinkite slaptažodį',
  mismatch: 'Slaptažodžiai nesutampa.',
  updateCta: 'Keisti slaptažodį',
  updating: 'Atnaujinama...',
  doneTitle: 'Slaptažodis pakeistas',
  doneBody: 'Dabar galite prisijungti nauju slaptažodžiu.',
  invalidToken: 'Atkūrimo nuoroda netinkama arba nebegalioja.',
  backToSignIn: 'Grįžti prie prisijungimo',
};

export default password;
