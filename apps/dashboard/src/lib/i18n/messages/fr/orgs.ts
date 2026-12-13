import type { Messages } from '../../types.js';

const orgs: Messages<'orgs'> = {
  organizations: 'Organisations',
  orgName: "Nom de l'organisation",
  createOrg: 'Créer une organisation',
  failedCreateOrg: "Échec de la création de l'organisation",
  pro: 'Pro',
  business: 'Business',
  failedLoadOrgs: 'Impossible de charger les organisations',
  ownSubscription: 'Chaque organisation est facturée séparément.',
  continueToPayment: 'Continuer vers le paiement',
  switchOrg: "Changer d'organisation",
};

export default orgs;
