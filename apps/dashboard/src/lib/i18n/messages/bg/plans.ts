import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/месец',
  exclTax: 'без ДДС',
  featureEncoding: {
    one: '{count} минута кодиране на месец',
    other: '{count} минути кодиране на месец',
  },
  featureAi: {
    one: '{count} AI минута на месец (транскрипции, субтитри, глави)',
    other: '{count} AI минути на месец (транскрипции, субтитри, глави)',
  },
  featureStorage: {
    one: '{count} GB хранилище',
    other: '{count} GB хранилище',
  },
  featureMembers: {
    one: '{count} член на екипа',
    other: '{count} членове на екипа',
  },
  featureNoSeatLimit: 'Без ограничение на местата',
  featureApiKeys: {
    one: '{count} API ключ',
    other: '{count} API ключа',
  },
  featureViews: 'Неограничени прегледи и трафик',
  featureStreaming: 'Адаптивен HLS стрийминг до 8K, плейър и публични страници',
  featurePriority: 'Приоритетна поддръжка',
  mostPopular: 'Най-популярен',
  selectPlan: 'Избор',
  choosePlan: 'Изберете план',
  selected: 'Избран',
  trialLine: {
    one: '{count}-дневен безплатен пробен период · изисква се карта · отказ по всяко време',
    other: '{count}-дневен безплатен пробен период · изисква се карта · отказ по всяко време',
  },
  startTrial: 'Стартиране на безплатен пробен период',
};

export default plans;
