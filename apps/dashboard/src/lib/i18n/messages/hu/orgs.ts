import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Szervezetek',
  orgName: 'Szervezet neve',
  createOrg: 'Szervezet létrehozása',
  failedCreateOrg: 'Nem sikerült létrehozni a szervezetet',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Nem sikerült betölteni a szervezeteket',
  ownSubscription: 'Minden szervezet külön számlát kap.',
  continueToPayment: 'Tovább a fizetéshez',
  switchOrg: 'Szervezetváltás',
};

export default orgs;
