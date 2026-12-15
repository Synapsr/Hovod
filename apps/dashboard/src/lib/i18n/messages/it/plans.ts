import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mese',
  exclTax: 'IVA esclusa',
  featureEncoding: {
    one: '{count} minuto di codifica al mese',
    other: '{count} minuti di codifica al mese',
  },
  featureAi: {
    one: '{count} minuto di IA al mese (trascrizioni, sottotitoli, capitoli)',
    other: '{count} minuti di IA al mese (trascrizioni, sottotitoli, capitoli)',
  },
  featureStorage: {
    one: '{count} GB di spazio',
    other: '{count} GB di spazio',
  },
  featureMembers: {
    one: '{count} membro del team',
    other: '{count} membri del team',
  },
  featureNoSeatLimit: 'Nessun limite di posti',
  featureApiKeys: {
    one: '{count} chiave API',
    other: '{count} chiavi API',
  },
  featureViews: 'Visualizzazioni e banda illimitate',
  featureStreaming: 'Streaming HLS adattivo fino a 8K, player e pagine pubbliche',
  featurePriority: 'Assistenza prioritaria',
  mostPopular: 'Il più scelto',
  selectPlan: 'Scegli',
  choosePlan: 'Scegli un piano',
  selected: 'Selezionato',
  trialLine: {
    one: 'Prova gratuita di {count} giorno · carta richiesta · annulli quando vuoi',
    other: 'Prova gratuita di {count} giorni · carta richiesta · annulli quando vuoi',
  },
  startTrial: 'Inizia la prova gratuita',
};

export default plans;
