import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mes.',
  exclTax: 'bez DPH',
  featureEncoding: {
    one: '{count} minúta kódovania mesačne',
    few: '{count} minúty kódovania mesačne',
    other: '{count} minút kódovania mesačne',
  },
  featureAi: {
    one: '{count} minúta AI mesačne (prepisy, titulky, kapitoly)',
    few: '{count} minúty AI mesačne (prepisy, titulky, kapitoly)',
    other: '{count} minút AI mesačne (prepisy, titulky, kapitoly)',
  },
  featureStorage: {
    one: '{count} GB úložiska',
    few: '{count} GB úložiska',
    other: '{count} GB úložiska',
  },
  featureMembers: {
    one: '{count} člen tímu',
    few: '{count} členovia tímu',
    other: '{count} členov tímu',
  },
  featureNoSeatLimit: 'Bez obmedzenia počtu miest',
  featureApiKeys: {
    one: '{count} API kľúč',
    few: '{count} API kľúče',
    other: '{count} API kľúčov',
  },
  featureViews: 'Neobmedzené zhliadnutia a prenos dát',
  featureStreaming: 'Adaptívne HLS streamovanie až do 8K, prehrávač a verejné stránky',
  featurePriority: 'Prioritná podpora',
  mostPopular: 'Najobľúbenejší',
  selectPlan: 'Vybrať',
  choosePlan: 'Vyberte plán',
  selected: 'Vybrané',
  trialLine: {
    one: '{count} deň zadarmo na vyskúšanie · nutná karta · kedykoľvek zrušiteľné',
    few: '{count} dni zadarmo na vyskúšanie · nutná karta · kedykoľvek zrušiteľné',
    other: '{count} dní zadarmo na vyskúšanie · nutná karta · kedykoľvek zrušiteľné',
  },
  startTrial: 'Spustiť skúšobné obdobie',
};

export default plans;
