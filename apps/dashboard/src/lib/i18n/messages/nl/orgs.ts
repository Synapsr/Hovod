import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organisaties',
  orgName: 'Naam van de organisatie',
  createOrg: 'Organisatie aanmaken',
  failedCreateOrg: 'De organisatie kon niet worden aangemaakt',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Organisaties konden niet worden geladen',
  ownSubscription: 'Elke organisatie wordt apart gefactureerd.',
  continueToPayment: 'Doorgaan naar betaling',
  switchOrg: 'Van organisatie wisselen',
};

export default orgs;
