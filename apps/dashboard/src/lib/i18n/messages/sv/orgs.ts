import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organisationer',
  orgName: 'Organisationens namn',
  createOrg: 'Skapa organisation',
  failedCreateOrg: 'Det gick inte att skapa organisationen',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Det gick inte att läsa in organisationerna',
  ownSubscription: 'Varje organisation faktureras separat.',
  continueToPayment: 'Fortsätt till betalning',
  switchOrg: 'Byt organisation',
};

export default orgs;
