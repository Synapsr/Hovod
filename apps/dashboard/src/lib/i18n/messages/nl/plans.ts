import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/maand',
  exclTax: 'excl. btw',
  featureEncoding: '{n} coderingsminuten per maand',
  featureAi: '{n} AI-minuten per maand (transcripten, ondertitels, hoofdstukken)',
  featureStorage: '{n} GB opslag',
  featureMembers: '{n} teamleden',
  featureApiKeys: '{n} API-sleutels',
  featureViews: 'Onbeperkte weergaven en bandbreedte',
  featureStreaming: 'Adaptieve HLS-streaming tot 1080p, speler en openbare pagina’s',
  featurePriority: 'Ondersteuning met voorrang',
  mostPopular: 'Meest gekozen',
  selectPlan: 'Kiezen',
  choosePlan: 'Kies een abonnement',
  selected: 'Gekozen',
  trialLine: '{days} dagen gratis proberen · creditcard vereist · altijd opzegbaar',
  startTrial: 'Gratis proefperiode starten',
};

export default plans;
