import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Организации',
  orgName: 'Име на организацията',
  createOrg: 'Създаване на организация',
  failedCreateOrg: 'Неуспешно създаване на организация',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Организациите не можаха да се заредят',
  ownSubscription: 'Всяка организация се фактурира отделно.',
  continueToPayment: 'Продължаване към плащане',
  switchOrg: 'Смяна на организацията',
};

export default orgs;
