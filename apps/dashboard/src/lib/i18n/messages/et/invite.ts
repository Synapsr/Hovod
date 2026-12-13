import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Said kutse',
  joinOrg: 'Liitu Hovod keskkonnas organisatsiooniga {org}',
  invitedAs: 'Kutse aadressile {email}',
  accept: 'Võta kutse vastu',
  accepting: 'Liitumine...',
  createAccountHint: 'Konto loomiseks vali nimi ja parool.',
  signInHint: 'Sul on juba Hovod konto. Kutse vastuvõtmisel lisatakse organisatsioon sellele kontole.',
  invalid: 'Kutse on vigane või aegunud.',
  loading: 'Kutse laadimine...',
  failedAccept: 'Kutset ei saanud vastu võtta',
};

export default invite;
