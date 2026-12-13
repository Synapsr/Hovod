import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organizzazioni',
  orgName: "Nome dell'organizzazione",
  createOrg: 'Crea organizzazione',
  failedCreateOrg: "Impossibile creare l'organizzazione",
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Impossibile caricare le organizzazioni',
  ownSubscription: 'Ogni organizzazione viene fatturata separatamente.',
  continueToPayment: 'Procedi al pagamento',
  switchOrg: 'Cambia organizzazione',
};

export default orgs;
