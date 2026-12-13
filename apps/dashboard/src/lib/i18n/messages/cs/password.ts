import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Obnovit heslo',
  forgotBody: 'Zadejte svou e-mailovou adresu a pošleme vám odkaz pro obnovení hesla.',
  sendLink: 'Odeslat odkaz',
  sending: 'Odesílání...',
  sentTitle: 'Zkontrolujte svou e-mailovou schránku',
  sentBody: 'Pokud pro adresu {email} existuje účet, odkaz pro obnovení je na cestě.',
  noEmailTitle: 'E-mail není na tomto serveru nakonfigurován',
  noEmailHint: 'Příkaz vypíše jednorázový odkaz platný jednu hodinu. Spouštíte Hovod ze zdrojového kódu? Použijte node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Tento server neumí odesílat e-maily, proto musí odkaz pro obnovení poskytnout jeho správce. Vytvoří ho tímto příkazem:',
  noEmailYourEmail: 'Váš e-mail (doplní se do příkazu)',
  noEmailCommand: 'Příkaz pro správce serveru',
  sentHelp: 'Nic nepřišlo ani po několika minutách? Zkontrolujte složku se spamem nebo zkuste jinou adresu.',
  tryAnotherEmail: 'Použít jiný e-mail',
  resetBody: 'Zvolte nové heslo ke svému účtu Hovod.',
  requestNewLink: 'Vyžádat nový odkaz',
};

export default password;
