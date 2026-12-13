import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mese',
  exclTax: 'IVA esclusa',
  featureEncoding: '{n} minuti di codifica al mese',
  featureAi: '{n} minuti di IA al mese (trascrizioni, sottotitoli, capitoli)',
  featureStorage: '{n} GB di spazio',
  featureMembers: '{n} membri del team',
  featureApiKeys: '{n} chiavi API',
  featureViews: 'Visualizzazioni e banda illimitate',
  featureStreaming: 'Streaming HLS adattivo fino a 1080p, player e pagine pubbliche',
  featurePriority: 'Assistenza prioritaria',
  mostPopular: 'Il più scelto',
  selectPlan: 'Scegli',
  choosePlan: 'Scegli un piano',
  selected: 'Selezionato',
  trialLine: 'Prova gratuita di {days} giorni · carta richiesta · annulli quando vuoi',
  startTrial: 'Inizia la prova gratuita',
};

export default plans;
