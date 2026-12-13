import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organisasjoner',
  orgName: 'Navn på organisasjonen',
  createOrg: 'Opprett organisasjon',
  failedCreateOrg: 'Kunne ikke opprette organisasjonen',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Kunne ikke laste inn organisasjonene',
  ownSubscription: 'Hver organisasjon faktureres separat.',
  continueToPayment: 'Fortsett til betaling',
  switchOrg: 'Bytt organisasjon',
};

export default orgs;
