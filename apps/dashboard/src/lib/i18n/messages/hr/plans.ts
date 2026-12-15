import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mj.',
  exclTax: 'bez PDV-a',
  featureEncoding: {
    one: '{count} minuta kodiranja mjesečno',
    few: '{count} minute kodiranja mjesečno',
    other: '{count} minuta kodiranja mjesečno',
  },
  featureAi: {
    one: '{count} minuta AI mjesečno (transkripti, titlovi, poglavlja)',
    few: '{count} minute AI mjesečno (transkripti, titlovi, poglavlja)',
    other: '{count} minuta AI mjesečno (transkripti, titlovi, poglavlja)',
  },
  featureStorage: {
    one: '{count} GB pohrane',
    few: '{count} GB pohrane',
    other: '{count} GB pohrane',
  },
  featureMembers: {
    one: '{count} član tima',
    few: '{count} člana tima',
    other: '{count} članova tima',
  },
  featureNoSeatLimit: 'Bez ograničenja mjesta',
  featureApiKeys: {
    one: '{count} API ključ',
    few: '{count} API ključa',
    other: '{count} API ključeva',
  },
  featureViews: 'Neograničeni pregledi i promet',
  featureStreaming: 'Prilagodljivo HLS strujanje do 8K, reproduktor i javne stranice',
  featurePriority: 'Prioritetna podrška',
  mostPopular: 'Najpopularniji',
  selectPlan: 'Odaberi',
  choosePlan: 'Odaberite paket',
  selected: 'Odabrano',
  trialLine: {
    one: '{count}-dnevno besplatno probno razdoblje · potrebna kartica · otkazivanje u bilo kojem trenutku',
    few: '{count}-dnevno besplatno probno razdoblje · potrebna kartica · otkazivanje u bilo kojem trenutku',
    other: '{count}-dnevno besplatno probno razdoblje · potrebna kartica · otkazivanje u bilo kojem trenutku',
  },
  startTrial: 'Započni besplatno probno razdoblje',
};

export default plans;
