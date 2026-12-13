import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organizações',
  orgName: 'Nome da organização',
  createOrg: 'Criar organização',
  failedCreateOrg: 'Não foi possível criar a organização',
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Não foi possível carregar as organizações',
  ownSubscription: 'Cada organização é faturada separadamente.',
  continueToPayment: 'Continuar para o pagamento',
  switchOrg: 'Mudar de organização',
};

export default orgs;
