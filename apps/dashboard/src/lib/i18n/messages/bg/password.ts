import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Нулиране на паролата',
  forgotBody: 'Въведете имейл адреса си и ще ви изпратим връзка за нулиране.',
  sendLink: 'Изпращане на връзка',
  sending: 'Изпращане...',
  sentTitle: 'Проверете пощата си',
  sentBody: 'Ако съществува профил за {email}, връзката за нулиране вече пътува.',
  noEmailTitle: 'Имейлът не е конфигуриран на този сървър',
  noEmailHint: 'Администратор може да изведе еднократна връзка за нулиране от сървъра с: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Изберете нова парола',
  newPassword: 'Нова парола',
  confirmPassword: 'Потвърждаване на паролата',
  mismatch: 'Двете пароли не съвпадат.',
  updateCta: 'Обновяване на паролата',
  updating: 'Обновяване...',
  doneTitle: 'Паролата е обновена',
  doneBody: 'Вече можете да влезете с новата си парола.',
  invalidToken: 'Тази връзка за нулиране е невалидна или е изтекла.',
  backToSignIn: 'Назад към входа',
};

export default password;
