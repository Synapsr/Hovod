import type { Messages } from '../../types.js';

const apiKeys: Messages<'apiKeys'> = {
  title: 'Clés API',
  subtitle: "Créez et gérez les clés d'accès programmatique",
  createKey: 'Créer une clé',
  keyLimitReached: 'Limite de clés atteinte',
  keysUsed: '{count} sur {limit} clés utilisées',
  keyCreated: 'Clé API créée',
  keyCreatedHint: "Copiez-la maintenant \u2014 elle ne sera plus affichée.",
  noKeys: 'Aucune clé API',
  noKeysHint: "Créez votre première clé pour accéder à l'API de manière programmatique",
  name: 'Nom',
  key: 'Clé',
  created: 'Créée le',
  lastUsed: 'Dernière utilisation',
  revoke: 'Révoquer',
  revoking: 'Révocation...',
  createApiKey: 'Créer une clé API',
  createKeyDesc: 'Donnez un nom descriptif à votre clé pour pouvoir l\'identifier facilement.',
  keyNamePlaceholder: 'ex. « Serveur de production »',
  revokeApiKey: 'Révoquer la clé API',
  revokeConfirm: 'Êtes-vous sûr de vouloir révoquer « {name} » ?',
  revokeWarning: 'Toute application utilisant cette clé perdra immédiatement son accès.',
  failedLoad: 'Échec du chargement des clés API',
  failedCreate: 'Échec de la création de la clé',
  failedRevoke: 'Échec de la révocation de la clé',
  keyLimitPlan: 'Votre forfait inclut {limit} clés API.',
};

export default apiKeys;
