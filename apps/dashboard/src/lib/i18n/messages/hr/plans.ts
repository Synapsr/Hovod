import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mj.',
  exclTax: 'bez PDV-a',
  featureEncoding: '{n} minuta kodiranja mjesečno',
  featureAi: '{n} minuta AI mjesečno (transkripti, titlovi, poglavlja)',
  featureStorage: '{n} GB pohrane',
  featureMembers: '{n} članova tima',
  featureApiKeys: '{n} API ključeva',
  featureViews: 'Neograničeni pregledi i promet',
  featureStreaming: 'Prilagodljivo HLS strujanje do 1080p, reproduktor i javne stranice',
  featurePriority: 'Prioritetna podrška',
  mostPopular: 'Najpopularniji',
  selectPlan: 'Odaberi',
  choosePlan: 'Odaberite paket',
  selected: 'Odabrano',
  trialLine: '{days}-dnevno besplatno probno razdoblje · potrebna kartica · otkazivanje u bilo kojem trenutku',
  startTrial: 'Započni besplatno probno razdoblje',
};

export default plans;
