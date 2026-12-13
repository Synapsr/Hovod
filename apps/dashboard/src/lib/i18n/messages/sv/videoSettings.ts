import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Videoinställningar',
  titleLabel: 'Titel',
  description: 'Beskrivning',
  descriptionPlaceholder: 'Lägg till en beskrivning...',
  publicPage: 'Offentlig sida',
  allowDownload: 'Tillåt nedladdning',
  allowDownloadDesc: 'Låt tittarna ladda ned originalfilen',
  showTranscript: 'Visa transkription',
  showTranscriptDesc: 'Visa transkriptionen under spelaren',
  showChapters: 'Visa kapitel',
  showChaptersDesc: 'Visa kapitellistan bredvid spelaren',
  showComments: 'Visa kommentarer',
  showCommentsDesc: 'Låt tittarna lämna kommentarer',
};

export default videoSettings;
