import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organizace',
  orgName: 'Název organizace',
  createOrg: 'Vytvořit organizaci',
  failedCreateOrg: 'Nepodařilo se vytvořit organizaci',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Nepodařilo se načíst organizace',
  ownSubscription: 'Každá organizace se účtuje samostatně.',
  continueToPayment: 'Pokračovat k platbě',
  switchOrg: 'Přepnout organizaci',
};

export default orgs;
