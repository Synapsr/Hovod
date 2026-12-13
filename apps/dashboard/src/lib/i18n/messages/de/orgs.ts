import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organisationen',
  orgName: 'Organisationsname',
  createOrg: 'Organisation erstellen',
  failedCreateOrg: 'Organisation konnte nicht erstellt werden',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Organisationen konnten nicht geladen werden',
  ownSubscription: 'Jede Organisation wird separat abgerechnet.',
  continueToPayment: 'Weiter zur Zahlung',
  switchOrg: 'Organisation wechseln',
};

export default orgs;
