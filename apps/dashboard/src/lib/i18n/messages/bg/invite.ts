import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Имате покана',
  joinOrg: 'Присъединете се към {org} в Hovod',
  invitedAs: 'Поканени като {email}',
  accept: 'Приемане на поканата',
  accepting: 'Присъединяване...',
  createAccountHint: 'Изберете име и парола, за да създадете профила си.',
  signInHint: 'Вече имате профил в Hovod — приемането ще добави тази организация към него.',
  invalid: 'Тази покана е невалидна или е изтекла.',
  loading: 'Зареждане на поканата...',
  failedAccept: 'Неуспешно приемане на поканата',
  passwordHint: '{email} вече има профил в Hovod. Въведете паролата на този профил, за да се присъедините.',
  passwordOf: 'Парола за {email}',
  wrongPassword: 'Грешна парола за този профил.',
  otherAccount: 'Влезли сте като {current}. При приемане този браузър ще влезе с профила {invited}.',
  loadFailed: 'Поканата не можа да се зареди. Проверете връзката си и опитайте отново.',
};

export default invite;
