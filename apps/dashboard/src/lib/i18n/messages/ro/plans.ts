import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/lună',
  exclTax: 'fără TVA',
  featureEncoding: '{n} de minute de codare pe lună',
  featureAi: '{n} de minute AI pe lună (transcrieri, subtitrări, capitole)',
  featureStorage: '{n} GB de stocare',
  featureMembers: '{n} membri ai echipei',
  featureApiKeys: '{n} chei API',
  featureViews: 'Vizionări și lățime de bandă nelimitate',
  featureStreaming: 'Streaming HLS adaptiv până la 1080p, player și pagini publice',
  featurePriority: 'Asistență prioritară',
  mostPopular: 'Cel mai popular',
  selectPlan: 'Selectează',
  choosePlan: 'Alegeți un plan',
  selected: 'Selectat',
  trialLine: 'Perioadă de probă gratuită de {days} zile · card necesar · anulare oricând',
  startTrial: 'Începe perioada de probă gratuită',
};

export default plans;
