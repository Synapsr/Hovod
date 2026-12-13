import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/Monat',
  exclTax: 'zzgl. Steuern',
  featureEncoding: '{n} Encoding-Minuten pro Monat',
  featureAi: '{n} KI-Minuten pro Monat (Transkripte, Untertitel, Kapitel)',
  featureStorage: '{n} GB Speicher',
  featureMembers: '{n} Teammitglieder',
  featureApiKeys: '{n} API-Schlüssel',
  featureViews: 'Unbegrenzte Views und Bandbreite',
  featureStreaming: 'Adaptives HLS-Streaming bis 1080p, Player und öffentliche Seiten',
  featurePriority: 'Priorisierter Support',
  mostPopular: 'Am beliebtesten',
  selectPlan: 'Auswählen',
  choosePlan: 'Tarif wählen',
  selected: 'Ausgewählt',
  trialLine: '{days} Tage kostenlos testen · Karte erforderlich · jederzeit kündbar',
  startTrial: 'Kostenlos testen',
};

export default plans;
