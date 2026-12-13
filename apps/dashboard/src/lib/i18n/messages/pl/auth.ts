import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Zaloguj się',
  signUp: 'Zarejestruj się',
  createAccount: 'Utwórz konto',
  createYourAccount: 'Utwórz swoje konto',
  signingIn: 'Logowanie...',
  creatingAccount: 'Tworzenie konta...',
  enterCredentials: 'Wpisz dane logowania, aby kontynuować',
  startManaging: 'Zacznij zarządzać swoimi filmami',
  name: 'Imię i nazwisko',
  yourName: 'Twoje imię i nazwisko',
  email: 'E-mail',
  emailPlaceholder: 'ty@przyklad.pl',
  password: 'Hasło',
  yourPassword: 'Twoje hasło',
  minChars: 'Min. 8 znaków',
  noAccount: 'Nie masz jeszcze konta?',
  haveAccount: 'Masz już konto?',
  orgName: 'Nazwa organizacji',
  orgNamePlaceholder: 'Acme sp. z o.o.',
  signupCloudSubtitle: 'Utwórz konto i wybierz plan. Aby dokończyć, nastąpi przekierowanie do naszego operatora płatności.',
  continueToPayment: 'Przejdź do płatności',
  redirectingToPayment: 'Przekierowywanie do płatności...',
  forgotPassword: 'Nie pamiętasz hasła?',
};

export default auth;
