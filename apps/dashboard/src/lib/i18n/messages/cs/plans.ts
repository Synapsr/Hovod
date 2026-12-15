import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/měs.',
  exclTax: 'bez DPH',
  featureEncoding: {
    one: '{count} minuta kódování měsíčně',
    few: '{count} minuty kódování měsíčně',
    other: '{count} minut kódování měsíčně',
  },
  featureAi: {
    one: '{count} minuta AI měsíčně (přepisy, titulky, kapitoly)',
    few: '{count} minuty AI měsíčně (přepisy, titulky, kapitoly)',
    other: '{count} minut AI měsíčně (přepisy, titulky, kapitoly)',
  },
  featureStorage: {
    one: '{count} GB úložiště',
    few: '{count} GB úložiště',
    other: '{count} GB úložiště',
  },
  featureMembers: {
    one: '{count} člen týmu',
    few: '{count} členové týmu',
    other: '{count} členů týmu',
  },
  featureNoSeatLimit: 'Bez omezení počtu míst',
  featureApiKeys: {
    one: '{count} API klíč',
    few: '{count} API klíče',
    other: '{count} API klíčů',
  },
  featureViews: 'Neomezená zhlédnutí a přenos dat',
  featureStreaming: 'Adaptivní HLS streamování až do 8K, přehrávač a veřejné stránky',
  featurePriority: 'Prioritní podpora',
  mostPopular: 'Nejoblíbenější',
  selectPlan: 'Vybrat',
  choosePlan: 'Vyberte tarif',
  selected: 'Vybráno',
  trialLine: {
    one: '{count} den zdarma na vyzkoušení · nutná karta · kdykoli zrušitelné',
    few: '{count} dny zdarma na vyzkoušení · nutná karta · kdykoli zrušitelné',
    other: '{count} dní zdarma na vyzkoušení · nutná karta · kdykoli zrušitelné',
  },
  startTrial: 'Spustit zkušební období',
};

export default plans;
