import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/Monat',
  exclTax: 'zzgl. Steuern',
  featureEncoding: {
    one: '{count} Encoding-Minute pro Monat',
    other: '{count} Encoding-Minuten pro Monat',
  },
  featureAi: {
    one: '{count} KI-Minute pro Monat (Transkripte, Untertitel, Kapitel)',
    other: '{count} KI-Minuten pro Monat (Transkripte, Untertitel, Kapitel)',
  },
  featureStorage: {
    one: '{count} GB Speicher',
    other: '{count} GB Speicher',
  },
  featureMembers: {
    one: '{count} Teammitglied',
    other: '{count} Teammitglieder',
  },
  featureNoSeatLimit: 'Kein Platzlimit',
  featureApiKeys: {
    one: '{count} API-Schlüssel',
    other: '{count} API-Schlüssel',
  },
  featureViews: 'Unbegrenzte Views und Bandbreite',
  featureStreaming: 'Adaptives HLS-Streaming bis 8K, Player und öffentliche Seiten',
  featurePriority: 'Priorisierter Support',
  mostPopular: 'Am beliebtesten',
  selectPlan: 'Auswählen',
  choosePlan: 'Tarif wählen',
  selected: 'Ausgewählt',
  trialLine: {
    one: '{count} Tag kostenlos testen · Karte erforderlich · jederzeit kündbar',
    other: '{count} Tage kostenlos testen · Karte erforderlich · jederzeit kündbar',
  },
  startTrial: 'Kostenlos testen',
};

export default plans;
