import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Videoindstillinger',
  titleLabel: 'Titel',
  description: 'Beskrivelse',
  descriptionPlaceholder: 'Tilføj en beskrivelse...',
  publicPage: 'Offentlig side',
  allowDownload: 'Tillad download',
  allowDownloadDesc: 'Lad seerne downloade originalfilen',
  showTranscript: 'Vis transskription',
  showTranscriptDesc: 'Vis transskriptionen under afspilleren',
  showChapters: 'Vis kapitler',
  showChaptersDesc: 'Vis kapitellisten ved siden af afspilleren',
  showComments: 'Vis kommentarer',
  showCommentsDesc: 'Lad seerne skrive kommentarer',
};

export default videoSettings;
