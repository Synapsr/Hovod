import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mois',
  exclTax: 'HT',
  featureEncoding: {
    one: '{count} minute d’encodage par mois',
    other: '{count} minutes d’encodage par mois',
  },
  featureAi: {
    one: '{count} minute d’IA par mois (transcriptions, sous-titres, chapitres)',
    other: '{count} minutes d’IA par mois (transcriptions, sous-titres, chapitres)',
  },
  featureStorage: {
    one: '{count} Go de stockage',
    other: '{count} Go de stockage',
  },
  featureMembers: {
    one: '{count} membre d’équipe',
    other: '{count} membres d’équipe',
  },
  featureNoSeatLimit: 'Sans limite de places',
  featureApiKeys: {
    one: '{count} clé API',
    other: '{count} clés API',
  },
  featureViews: 'Vues et bande passante illimitées',
  featureStreaming: 'Streaming HLS adaptatif jusqu’en 8K, lecteur et pages publiques',
  featurePriority: 'Support prioritaire',
  mostPopular: 'Le plus choisi',
  selectPlan: 'Choisir',
  choosePlan: 'Choisir une offre',
  selected: 'Sélectionné',
  trialLine: {
    one: 'Essai gratuit de {count} jour · carte requise · résiliable à tout moment',
    other: 'Essai gratuit de {count} jours · carte requise · résiliable à tout moment',
  },
  startTrial: 'Commencer l’essai gratuit',
};

export default plans;
