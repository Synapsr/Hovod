import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Je bent uitgenodigd',
  joinOrg: 'Word lid van {org} op Hovod',
  invitedAs: 'Uitgenodigd als {email}',
  accept: 'Uitnodiging accepteren',
  accepting: 'Lid worden...',
  createAccountHint: 'Kies een naam en een wachtwoord om je account aan te maken.',
  signInHint: 'Je hebt al een Hovod-account: als je accepteert, wordt deze organisatie eraan toegevoegd.',
  invalid: 'Deze uitnodiging is ongeldig of verlopen.',
  loading: 'Uitnodiging laden...',
  failedAccept: 'De uitnodiging kon niet worden geaccepteerd',
};

export default invite;
