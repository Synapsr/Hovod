import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mes.',
  exclTax: 'bez DPH',
  featureEncoding: '{n} minút kódovania mesačne',
  featureAi: '{n} minút AI mesačne (prepisy, titulky, kapitoly)',
  featureStorage: '{n} GB úložiska',
  featureMembers: '{n} členov tímu',
  featureApiKeys: '{n} API kľúčov',
  featureViews: 'Neobmedzené zhliadnutia a prenos dát',
  featureStreaming: 'Adaptívne HLS streamovanie až do 1080p, prehrávač a verejné stránky',
  featurePriority: 'Prioritná podpora',
  mostPopular: 'Najobľúbenejší',
  selectPlan: 'Vybrať',
  choosePlan: 'Vyberte plán',
  selected: 'Vybrané',
  trialLine: '{days} dní zadarmo na vyskúšanie · nutná karta · kedykoľvek zrušiteľné',
  startTrial: 'Spustiť skúšobné obdobie',
};

export default plans;
