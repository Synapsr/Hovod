import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mois',
  exclTax: 'HT',
  featureEncoding: '{n} minutes d’encodage par mois',
  featureAi: '{n} minutes d’IA par mois (transcriptions, sous-titres, chapitres)',
  featureStorage: '{n} Go de stockage',
  featureMembers: '{n} membres d’équipe',
  featureApiKeys: '{n} clés API',
  featureViews: 'Vues et bande passante illimitées',
  featureStreaming: 'Streaming HLS adaptatif jusqu’en 1080p, lecteur et pages publiques',
  featurePriority: 'Support prioritaire',
  mostPopular: 'Le plus choisi',
  selectPlan: 'Choisir',
  choosePlan: 'Choisir une offre',
  selected: 'Sélectionné',
  trialLine: 'Essai gratuit de {days} jours · carte requise · résiliable à tout moment',
  startTrial: 'Commencer l’essai gratuit',
};

export default plans;
