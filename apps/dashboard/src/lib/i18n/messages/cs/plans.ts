import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/měs.',
  exclTax: 'bez DPH',
  featureEncoding: '{n} minut kódování měsíčně',
  featureAi: '{n} minut AI měsíčně (přepisy, titulky, kapitoly)',
  featureStorage: '{n} GB úložiště',
  featureMembers: '{n} členů týmu',
  featureApiKeys: '{n} API klíčů',
  featureViews: 'Neomezená zhlédnutí a přenos dat',
  featureStreaming: 'Adaptivní HLS streamování až do 1080p, přehrávač a veřejné stránky',
  featurePriority: 'Prioritní podpora',
  mostPopular: 'Nejoblíbenější',
  selectPlan: 'Vybrat',
  choosePlan: 'Vyberte tarif',
  selected: 'Vybráno',
  trialLine: '{days} dní zdarma na vyzkoušení · nutná karta · kdykoli zrušitelné',
  startTrial: 'Spustit zkušební období',
};

export default plans;
