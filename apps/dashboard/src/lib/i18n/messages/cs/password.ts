import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Obnovit heslo',
  forgotBody: 'Zadejte svou e-mailovou adresu a pošleme vám odkaz pro obnovení hesla.',
  sendLink: 'Odeslat odkaz',
  sending: 'Odesílání...',
  sentTitle: 'Zkontrolujte svou e-mailovou schránku',
  sentBody: 'Pokud pro adresu {email} existuje účet, odkaz pro obnovení je na cestě.',
  noEmailTitle: 'E-mail není na tomto serveru nakonfigurován',
  noEmailHint: 'Správce může ze serveru vypsat jednorázový odkaz pro obnovení příkazem: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Zvolte nové heslo',
  newPassword: 'Nové heslo',
  confirmPassword: 'Potvrdit heslo',
  mismatch: 'Hesla se neshodují.',
  updateCta: 'Aktualizovat heslo',
  updating: 'Aktualizace...',
  doneTitle: 'Heslo aktualizováno',
  doneBody: 'Nyní se můžete přihlásit pomocí nového hesla.',
  invalidToken: 'Tento odkaz pro obnovení je neplatný nebo vypršel.',
  backToSignIn: 'Zpět na přihlášení',
};

export default password;
