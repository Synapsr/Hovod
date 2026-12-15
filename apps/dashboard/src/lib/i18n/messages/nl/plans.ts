import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/maand',
  exclTax: 'excl. btw',
  featureEncoding: {
    one: '{count} coderingsminuut per maand',
    other: '{count} coderingsminuten per maand',
  },
  featureAi: {
    one: '{count} AI-minuut per maand (transcripten, ondertitels, hoofdstukken)',
    other: '{count} AI-minuten per maand (transcripten, ondertitels, hoofdstukken)',
  },
  featureStorage: {
    one: '{count} GB opslag',
    other: '{count} GB opslag',
  },
  featureMembers: {
    one: '{count} teamlid',
    other: '{count} teamleden',
  },
  featureNoSeatLimit: 'Geen limiet op plaatsen',
  featureApiKeys: {
    one: '{count} API-sleutel',
    other: '{count} API-sleutels',
  },
  featureViews: 'Onbeperkte weergaven en bandbreedte',
  featureStreaming: 'Adaptieve HLS-streaming tot 8K, speler en openbare pagina’s',
  featurePriority: 'Ondersteuning met voorrang',
  mostPopular: 'Meest gekozen',
  selectPlan: 'Kiezen',
  choosePlan: 'Kies een abonnement',
  selected: 'Gekozen',
  trialLine: {
    one: '{count} dag gratis proberen · creditcard vereist · altijd opzegbaar',
    other: '{count} dagen gratis proberen · creditcard vereist · altijd opzegbaar',
  },
  startTrial: 'Gratis proefperiode starten',
};

export default plans;
