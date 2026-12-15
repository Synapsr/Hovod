import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/μήνα',
  exclTax: 'χωρίς φόρους',
  featureEncoding: {
    one: '{count} λεπτό κωδικοποίησης ανά μήνα',
    other: '{count} λεπτά κωδικοποίησης ανά μήνα',
  },
  featureAi: {
    one: '{count} λεπτό AI ανά μήνα (μεταγραφές, υπότιτλοι, κεφάλαια)',
    other: '{count} λεπτά AI ανά μήνα (μεταγραφές, υπότιτλοι, κεφάλαια)',
  },
  featureStorage: {
    one: 'Χώρος αποθήκευσης: {count} GB',
    other: 'Χώρος αποθήκευσης: {count} GB',
  },
  featureMembers: {
    one: '{count} μέλος ομάδας',
    other: '{count} μέλη ομάδας',
  },
  featureNoSeatLimit: 'Χωρίς όριο θέσεων',
  featureApiKeys: {
    one: '{count} κλειδί API',
    other: '{count} κλειδιά API',
  },
  featureViews: 'Απεριόριστες προβολές και εύρος ζώνης',
  featureStreaming: 'Προσαρμοστική ροή HLS έως 8K, πρόγραμμα αναπαραγωγής και δημόσιες σελίδες',
  featurePriority: 'Υποστήριξη κατά προτεραιότητα',
  mostPopular: 'Δημοφιλέστερο',
  selectPlan: 'Επιλογή',
  choosePlan: 'Επιλέξτε πρόγραμμα',
  selected: 'Επιλέχθηκε',
  trialLine: {
    one: 'Δωρεάν δοκιμή {count} ημέρας · απαιτείται κάρτα · ακύρωση ανά πάσα στιγμή',
    other: 'Δωρεάν δοκιμή {count} ημερών · απαιτείται κάρτα · ακύρωση ανά πάσα στιγμή',
  },
  startTrial: 'Έναρξη δωρεάν δοκιμής',
};

export default plans;
