import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Přihlásit se',
  signUp: 'Zaregistrovat se',
  createAccount: 'Vytvořit účet',
  createYourAccount: 'Vytvořte si účet',
  signingIn: 'Přihlašování...',
  creatingAccount: 'Vytváření účtu...',
  enterCredentials: 'Pro pokračování zadejte své přihlašovací údaje',
  startManaging: 'Začněte spravovat svá videa',
  name: 'Jméno',
  yourName: 'Vaše jméno',
  email: 'E-mail',
  emailPlaceholder: 'vy@priklad.cz',
  password: 'Heslo',
  yourPassword: 'Vaše heslo',
  minChars: 'Min. 8 znaků',
  noAccount: 'Nemáte ještě účet?',
  haveAccount: 'Už máte účet?',
  orgName: 'Název organizace',
  orgNamePlaceholder: 'Acme s.r.o.',
  signupCloudSubtitle: 'Vytvořte si účet a vyberte tarif. Pro dokončení budete přesměrováni na našeho poskytovatele plateb.',
  continueToPayment: 'Pokračovat k platbě',
  redirectingToPayment: 'Přesměrování k platbě...',
  forgotPassword: 'Zapomněli jste heslo?',
};

export default auth;
