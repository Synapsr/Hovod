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
};

export default invite;
