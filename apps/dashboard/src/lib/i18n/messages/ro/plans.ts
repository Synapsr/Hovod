import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/lună',
  exclTax: 'fără TVA',
  featureEncoding: {
    one: '{count} minut de codare pe lună',
    few: '{count} minute de codare pe lună',
    other: '{count} de minute de codare pe lună',
  },
  featureAi: {
    one: '{count} minut AI pe lună (transcrieri, subtitrări, capitole)',
    few: '{count} minute AI pe lună (transcrieri, subtitrări, capitole)',
    other: '{count} de minute AI pe lună (transcrieri, subtitrări, capitole)',
  },
  featureStorage: {
    one: '{count} GB de stocare',
    few: '{count} GB de stocare',
    other: '{count} GB de stocare',
  },
  featureMembers: {
    one: '{count} membru al echipei',
    few: '{count} membri ai echipei',
    other: '{count} de membri ai echipei',
  },
  featureNoSeatLimit: 'Fără limită de locuri',
  featureApiKeys: {
    one: '{count} cheie API',
    few: '{count} chei API',
    other: '{count} de chei API',
  },
  featureViews: 'Vizionări și lățime de bandă nelimitate',
  featureStreaming: 'Streaming HLS adaptiv până la 8K, player și pagini publice',
  featurePriority: 'Asistență prioritară',
  mostPopular: 'Cel mai popular',
  selectPlan: 'Selectează',
  choosePlan: 'Alegeți un plan',
  selected: 'Selectat',
  trialLine: {
    one: 'Perioadă de probă gratuită de {count} zi · card necesar · anulare oricând',
    few: 'Perioadă de probă gratuită de {count} zile · card necesar · anulare oricând',
    other: 'Perioadă de probă gratuită de {count} de zile · card necesar · anulare oricând',
  },
  startTrial: 'Începe perioada de probă gratuită',
};

export default plans;
