import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/месец',
  exclTax: 'без ДДС',
  featureEncoding: '{n} минути кодиране на месец',
  featureAi: '{n} AI минути на месец (транскрипции, субтитри, глави)',
  featureStorage: '{n} GB хранилище',
  featureMembers: '{n} членове на екипа',
  featureApiKeys: '{n} API ключа',
  featureViews: 'Неограничени прегледи и трафик',
  featureStreaming: 'Адаптивен HLS стрийминг до 1080p, плейър и публични страници',
  featurePriority: 'Приоритетна поддръжка',
  mostPopular: 'Най-популярен',
  selectPlan: 'Избор',
  choosePlan: 'Изберете план',
  selected: 'Избран',
  trialLine: '{days}-дневен безплатен пробен период · изисква се карта · отказ по всяко време',
  startTrial: 'Стартиране на безплатен пробен период',
};

export default plans;
