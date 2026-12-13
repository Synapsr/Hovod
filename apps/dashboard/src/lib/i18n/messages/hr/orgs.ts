import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organizacije',
  orgName: 'Naziv organizacije',
  createOrg: 'Stvori organizaciju',
  failedCreateOrg: 'Stvaranje organizacije nije uspjelo',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Učitavanje organizacija nije uspjelo',
  ownSubscription: 'Svaka se organizacija naplaćuje zasebno.',
  continueToPayment: 'Nastavi na plaćanje',
  switchOrg: 'Promijeni organizaciju',
};

export default orgs;
