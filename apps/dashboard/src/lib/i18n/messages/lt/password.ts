import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Atkurti slaptažodį',
  forgotBody: 'Įveskite el. pašto adresą ir atsiųsime atkūrimo nuorodą.',
  sendLink: 'Siųsti atkūrimo nuorodą',
  sending: 'Siunčiama...',
  sentTitle: 'Patikrinkite el. paštą',
  sentBody: 'Jei paskyra adresu {email} yra, išsiųsime atkūrimo nuorodą.',
  noEmailTitle: 'Šiame serveryje el. paštas nesukonfigūruotas',
  noEmailHint: 'Komanda parodo vienkartinę nuorodą, galiojančią vieną valandą. Hovod paleidžiate iš išeities kodo? Naudokite node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Šis serveris negali siųsti el. laiškų, todėl atkūrimo nuorodą turi suteikti jo administratorius. Jis gali ją sukurti šia komanda:',
  noEmailYourEmail: 'Jūsų el. paštas (įrašomas į komandą)',
  noEmailCommand: 'Komanda serverio administratoriui',
  sentHelp: 'Po kelių minučių nieko negavote? Patikrinkite šlamšto aplanką arba pabandykite kitą adresą.',
  tryAnotherEmail: 'Naudoti kitą el. paštą',
  resetBody: 'Pasirinkite naują Hovod paskyros slaptažodį.',
  requestNewLink: 'Prašyti naujos nuorodos',
};

export default password;
