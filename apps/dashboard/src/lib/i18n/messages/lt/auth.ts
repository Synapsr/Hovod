import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Prisijungti',
  signUp: 'Registruotis',
  createAccount: 'Sukurti paskyrą',
  createYourAccount: 'Susikurkite paskyrą',
  signingIn: 'Jungiamasi...',
  creatingAccount: 'Kuriama paskyra...',
  enterCredentials: 'Norėdami tęsti, įveskite prisijungimo duomenis',
  startManaging: 'Pradėkite tvarkyti vaizdo įrašus',
  name: 'Vardas',
  yourName: 'Jūsų vardas',
  email: 'El. paštas',
  emailPlaceholder: 'you@example.com',
  password: 'Slaptažodis',
  yourPassword: 'Jūsų slaptažodis',
  minChars: 'Bent 8 ženklai',
  noAccount: 'Neturite paskyros?',
  haveAccount: 'Jau turite paskyrą?',
  orgName: 'Organizacijos pavadinimas',
  orgNamePlaceholder: 'Acme Inc.',
  signupCloudSubtitle: 'Sukurkite paskyrą ir pasirinkite planą. Procesą užbaigsite mokėjimo paslaugų teikėjo svetainėje.',
  continueToPayment: 'Pereiti prie mokėjimo',
  redirectingToPayment: 'Nukreipiama mokėti...',
  forgotPassword: 'Pamiršote slaptažodį?',
};

export default auth;
