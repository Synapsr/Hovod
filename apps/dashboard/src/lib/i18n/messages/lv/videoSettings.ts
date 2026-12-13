import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Video iestatījumi',
  titleLabel: 'Nosaukums',
  description: 'Apraksts',
  descriptionPlaceholder: 'Pievienot aprakstu...',
  publicPage: 'Publiskā lapa',
  allowDownload: 'Atļaut lejupielādi',
  allowDownloadDesc: 'Ļaut skatītājiem lejupielādēt sākotnējo failu',
  showTranscript: 'Rādīt transkriptu',
  showTranscriptDesc: 'Rādīt transkriptu zem atskaņotāja',
  showChapters: 'Rādīt nodaļas',
  showChaptersDesc: 'Rādīt nodaļu sarakstu blakus atskaņotājam',
  showComments: 'Rādīt komentārus',
  showCommentsDesc: 'Ļaut skatītājiem komentēt',
};

export default videoSettings;
