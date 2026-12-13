import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Ρυθμίσεις βίντεο',
  titleLabel: 'Τίτλος',
  description: 'Περιγραφή',
  descriptionPlaceholder: 'Προσθήκη περιγραφής...',
  publicPage: 'Δημόσια σελίδα',
  allowDownload: 'Να επιτρέπεται η λήψη',
  allowDownloadDesc: 'Οι θεατές μπορούν να κατεβάσουν το αρχικό αρχείο',
  showTranscript: 'Εμφάνιση μεταγραφής',
  showTranscriptDesc: 'Εμφάνιση μεταγραφής κάτω από το βίντεο',
  showChapters: 'Εμφάνιση κεφαλαίων',
  showChaptersDesc: 'Λίστα κεφαλαίων δίπλα στο βίντεο',
  showComments: 'Εμφάνιση σχολίων',
  showCommentsDesc: 'Οι θεατές μπορούν να σχολιάζουν',
};

export default videoSettings;
