import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Videoinnstillinger',
  titleLabel: 'Tittel',
  description: 'Beskrivelse',
  descriptionPlaceholder: 'Legg til en beskrivelse...',
  publicPage: 'Offentlig side',
  allowDownload: 'Tillat nedlasting',
  allowDownloadDesc: 'La seerne laste ned originalfilen',
  showTranscript: 'Vis transkripsjon',
  showTranscriptDesc: 'Vis transkripsjonen under avspilleren',
  showChapters: 'Vis kapitler',
  showChaptersDesc: 'Vis kapittellisten ved siden av avspilleren',
  showComments: 'Vis kommentarer',
  showCommentsDesc: 'La seerne legge igjen kommentarer',
};

export default videoSettings;
