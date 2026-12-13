import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Sinut on kutsuttu',
  joinOrg: 'Liity organisaatioon {org} Hovodissa',
  invitedAs: 'Kutsuttu osoitteella {email}',
  accept: 'Hyväksy kutsu',
  accepting: 'Liitytään...',
  createAccountHint: 'Valitse nimi ja salasana luodaksesi tilisi.',
  signInHint: 'Sinulla on jo Hovod-tili – kun hyväksyt kutsun, tämä organisaatio lisätään siihen.',
  invalid: 'Tämä kutsu on virheellinen tai vanhentunut.',
  loading: 'Ladataan kutsua...',
  failedAccept: 'Kutsua ei voitu hyväksyä',
};

export default invite;
