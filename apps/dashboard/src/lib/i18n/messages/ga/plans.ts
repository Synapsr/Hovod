import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/mí',
  exclTax: 'gan cháin',
  featureEncoding: {
    one: '{count} nóiméad ionchódaithe sa mhí',
    two: '{count} nóiméad ionchódaithe sa mhí',
    few: '{count} nóiméad ionchódaithe sa mhí',
    many: '{count} nóiméad ionchódaithe sa mhí',
    other: '{count} nóiméad ionchódaithe sa mhí',
  },
  featureAi: {
    one: '{count} nóiméad IS sa mhí (tras-scríbhinní, fotheidil, caibidlí)',
    two: '{count} nóiméad IS sa mhí (tras-scríbhinní, fotheidil, caibidlí)',
    few: '{count} nóiméad IS sa mhí (tras-scríbhinní, fotheidil, caibidlí)',
    many: '{count} nóiméad IS sa mhí (tras-scríbhinní, fotheidil, caibidlí)',
    other: '{count} nóiméad IS sa mhí (tras-scríbhinní, fotheidil, caibidlí)',
  },
  featureStorage: {
    one: 'Stóras: {count} GB',
    two: 'Stóras: {count} GB',
    few: 'Stóras: {count} GB',
    many: 'Stóras: {count} GB',
    other: 'Stóras: {count} GB',
  },
  featureMembers: {
    one: '{count} bhall foirne',
    two: '{count} bhall foirne',
    few: '{count} bhall foirne',
    many: '{count} mball foirne',
    other: '{count} ball foirne',
  },
  featureNoSeatLimit: 'Gan teorainn suíochán',
  featureApiKeys: {
    one: '{count} eochair API',
    two: '{count} eochair API',
    few: '{count} eochair API',
    many: '{count} n-eochair API',
    other: '{count} eochair API',
  },
  featureViews: 'Amhairc agus bandaleithead gan teorainn',
  featureStreaming: 'Sruthú oiriúnaitheach HLS suas le 8K, seinnteoir agus leathanaigh phoiblí',
  featurePriority: 'Tacaíocht tosaíochta',
  mostPopular: 'Is mó tóir',
  selectPlan: 'Roghnaigh',
  choosePlan: 'Roghnaigh plean',
  selected: 'Roghnaithe',
  trialLine: {
    one: 'Triail saor in aisce (laethanta: {count}) · cárta de dhíth · cealaigh am ar bith',
    two: 'Triail saor in aisce (laethanta: {count}) · cárta de dhíth · cealaigh am ar bith',
    few: 'Triail saor in aisce (laethanta: {count}) · cárta de dhíth · cealaigh am ar bith',
    many: 'Triail saor in aisce (laethanta: {count}) · cárta de dhíth · cealaigh am ar bith',
    other: 'Triail saor in aisce (laethanta: {count}) · cárta de dhíth · cealaigh am ar bith',
  },
  startTrial: 'Tosaigh triail saor in aisce',
};

export default plans;
