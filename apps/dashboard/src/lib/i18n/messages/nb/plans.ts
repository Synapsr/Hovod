import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mnd.',
  exclTax: 'ekskl. mva.',
  featureEncoding: '{n} kodingsminutter per måned',
  featureAi: '{n} KI-minutter per måned (transkripsjoner, undertekster, kapitler)',
  featureStorage: '{n} GB lagring',
  featureMembers: '{n} teammedlemmer',
  featureApiKeys: '{n} API-nøkler',
  featureViews: 'Ubegrensede visninger og båndbredde',
  featureStreaming: 'Adaptiv HLS-strømming opptil 1080p, avspiller og offentlige sider',
  featurePriority: 'Prioritert kundestøtte',
  mostPopular: 'Mest populær',
  selectPlan: 'Velg',
  choosePlan: 'Velg et abonnement',
  selected: 'Valgt',
  trialLine: '{days} dagers gratis prøveperiode · kort kreves · si opp når som helst',
  startTrial: 'Start gratis prøveperiode',
};

export default plans;
