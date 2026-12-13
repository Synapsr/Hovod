import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organizacje',
  orgName: 'Nazwa organizacji',
  createOrg: 'Utwórz organizację',
  failedCreateOrg: 'Nie udało się utworzyć organizacji',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Nie udało się wczytać organizacji',
  ownSubscription: 'Każda organizacja jest rozliczana osobno.',
  continueToPayment: 'Przejdź do płatności',
  switchOrg: 'Zmień organizację',
};

export default orgs;
