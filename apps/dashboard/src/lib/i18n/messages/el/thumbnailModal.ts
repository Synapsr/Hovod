import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Μικρογραφία',
  description: 'Ανεβάστε εικόνα ή επαναφέρετε το αυτόματα επιλεγμένο καρέ.',
  custom: 'Προσαρμοσμένο',
  auto: 'Αυτόματη δημιουργία',
  none: 'Χωρίς μικρογραφία ακόμα',
  newBadge: 'Νέα',
  dropHint: 'Σύρετε εικόνα ή πατήστε για επιλογή',
  formats: 'JPG, PNG ή WebP · έως 10 MB',
  setThumbnail: 'Ορισμός ως μικρογραφίας',
  resetToAuto: 'Επαναφορά σε αυτόματη',
  errorType: 'Μη υποστηριζόμενη μορφή. Χρησιμοποιήστε JPG, PNG ή WebP.',
  errorSize: 'Πολύ μεγάλη εικόνα (έως 10 MB).',
  errorUpload: 'Αδυναμία ενημέρωσης μικρογραφίας.',
};

export default thumbnailModal;
