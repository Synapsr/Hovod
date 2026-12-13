import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organisaatiot',
  orgName: 'Organisaation nimi',
  createOrg: 'Luo organisaatio',
  failedCreateOrg: 'Organisaatiota ei voitu luoda',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Organisaatioita ei voitu ladata',
  ownSubscription: 'Jokainen organisaatio laskutetaan erikseen.',
  continueToPayment: 'Siirry maksamaan',
  switchOrg: 'Vaihda organisaatiota',
};

export default orgs;
