import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organizácie',
  orgName: 'Názov organizácie',
  createOrg: 'Vytvoriť organizáciu',
  failedCreateOrg: 'Nepodarilo sa vytvoriť organizáciu',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Nepodarilo sa načítať organizácie',
  ownSubscription: 'Každá organizácia sa účtuje samostatne.',
  continueToPayment: 'Pokračovať k platbe',
  switchOrg: 'Prepnúť organizáciu',
};

export default orgs;
