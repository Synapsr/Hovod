import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Вход',
  signUp: 'Регистрация',
  createAccount: 'Създаване на профил',
  createYourAccount: 'Създайте своя профил',
  signingIn: 'Влизане...',
  creatingAccount: 'Създаване на профил...',
  enterCredentials: 'Въведете данните си за вход, за да продължите',
  startManaging: 'Започнете да управлявате видеоклиповете си',
  name: 'Име',
  yourName: 'Вашето име',
  email: 'Имейл',
  emailPlaceholder: 'vie@primer.bg',
  password: 'Парола',
  yourPassword: 'Вашата парола',
  minChars: 'Мин. 8 знака',
  noAccount: 'Нямате профил?',
  haveAccount: 'Вече имате профил?',
  orgName: 'Име на организацията',
  orgNamePlaceholder: 'Acme ООД',
  signupCloudSubtitle: 'Създайте профил и изберете план. Ще бъдете пренасочени към нашия доставчик на плащания, за да завършите.',
  continueToPayment: 'Продължаване към плащане',
  redirectingToPayment: 'Пренасочване към плащане...',
  forgotPassword: 'Забравена парола?',
};

export default auth;
