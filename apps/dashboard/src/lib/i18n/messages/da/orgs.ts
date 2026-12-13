import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organisationer',
  orgName: 'Organisationens navn',
  createOrg: 'Opret organisation',
  failedCreateOrg: 'Organisationen kunne ikke oprettes',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Organisationerne kunne ikke indlæses',
  ownSubscription: 'Hver organisation faktureres separat.',
  continueToPayment: 'Fortsæt til betaling',
  switchOrg: 'Skift organisation',
};

export default orgs;
