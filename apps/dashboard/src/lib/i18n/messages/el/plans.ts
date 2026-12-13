import type { Messages } from '../../types.js';

const plans: Messages<'plans'> = {
  pro: 'Pro',
  business: 'Business',
  perMonth: '/μήνα',
  exclTax: 'χωρίς φόρους',
  featureEncoding: 'Λεπτά κωδικοποίησης ανά μήνα: {n}',
  featureAi: 'Λεπτά AI ανά μήνα: {n} (μεταγραφές, υπότιτλοι, κεφάλαια)',
  featureStorage: 'Χώρος αποθήκευσης: {n} GB',
  featureMembers: 'Μέλη ομάδας: {n}',
  featureApiKeys: 'Κλειδιά API: {n}',
  featureViews: 'Απεριόριστες προβολές και εύρος ζώνης',
  featureStreaming: 'Προσαρμοστική ροή HLS έως 1080p, πρόγραμμα αναπαραγωγής και δημόσιες σελίδες',
  featurePriority: 'Υποστήριξη κατά προτεραιότητα',
  mostPopular: 'Δημοφιλέστερο',
  selectPlan: 'Επιλογή',
  choosePlan: 'Επιλέξτε πρόγραμμα',
  selected: 'Επιλέχθηκε',
  trialLine: 'Δωρεάν δοκιμή {days} ημερών · απαιτείται κάρτα · ακύρωση ανά πάσα στιγμή',
  startTrial: 'Έναρξη δωρεάν δοκιμής',
};

export default plans;
