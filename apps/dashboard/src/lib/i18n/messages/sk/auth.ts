import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Prihlásiť sa',
  signUp: 'Zaregistrovať sa',
  createAccount: 'Vytvoriť účet',
  createYourAccount: 'Vytvorte si účet',
  signingIn: 'Prihlasuje sa...',
  creatingAccount: 'Vytvára sa účet...',
  enterCredentials: 'Pre pokračovanie zadajte svoje prihlasovacie údaje',
  startManaging: 'Začnite spravovať svoje videá',
  name: 'Meno',
  yourName: 'Vaše meno',
  email: 'E-mail',
  emailPlaceholder: 'vy@priklad.sk',
  password: 'Heslo',
  yourPassword: 'Vaše heslo',
  minChars: 'Min. 8 znakov',
  noAccount: 'Nemáte ešte účet?',
  haveAccount: 'Už máte účet?',
  orgName: 'Názov organizácie',
  orgNamePlaceholder: 'Acme s.r.o.',
  signupCloudSubtitle: 'Vytvorte si účet a vyberte plán. Na dokončenie budete presmerovaní na nášho poskytovateľa platieb.',
  continueToPayment: 'Pokračovať k platbe',
  redirectingToPayment: 'Presmerovanie k platbe...',
  forgotPassword: 'Zabudli ste heslo?',
};

export default auth;
