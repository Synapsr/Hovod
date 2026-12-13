import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organisatsioonid',
  orgName: 'Organisatsiooni nimi',
  createOrg: 'Loo organisatsioon',
  failedCreateOrg: 'Organisatsiooni ei saanud luua',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Organisatsioone ei saanud laadida',
  ownSubscription: 'Iga organisatsiooni eest esitatakse arve eraldi.',
  continueToPayment: 'Jätka maksmisega',
  switchOrg: 'Vaheta organisatsiooni',
};

export default orgs;
