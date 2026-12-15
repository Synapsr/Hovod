import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mnd.',
  exclTax: 'ekskl. mva.',
  featureEncoding: {
    one: '{count} kodingsminutt per måned',
    other: '{count} kodingsminutter per måned',
  },
  featureAi: {
    one: '{count} KI-minutt per måned (transkripsjoner, undertekster, kapitler)',
    other: '{count} KI-minutter per måned (transkripsjoner, undertekster, kapitler)',
  },
  featureStorage: {
    one: '{count} GB lagring',
    other: '{count} GB lagring',
  },
  featureMembers: {
    one: '{count} teammedlem',
    other: '{count} teammedlemmer',
  },
  featureNoSeatLimit: 'Ingen plassgrense',
  featureApiKeys: {
    one: '{count} API-nøkkel',
    other: '{count} API-nøkler',
  },
  featureViews: 'Ubegrensede visninger og båndbredde',
  featureStreaming: 'Adaptiv HLS-strømming opptil 8K, avspiller og offentlige sider',
  featurePriority: 'Prioritert kundestøtte',
  mostPopular: 'Mest populær',
  selectPlan: 'Velg',
  choosePlan: 'Velg et abonnement',
  selected: 'Valgt',
  trialLine: {
    one: '{count} dags gratis prøveperiode · kort kreves · si opp når som helst',
    other: '{count} dagers gratis prøveperiode · kort kreves · si opp når som helst',
  },
  startTrial: 'Start gratis prøveperiode',
};

export default plans;
