import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Video seaded',
  titleLabel: 'Pealkiri',
  description: 'Kirjeldus',
  descriptionPlaceholder: 'Lisa kirjeldus...',
  publicPage: 'Avalik leht',
  allowDownload: 'Luba allalaadimine',
  allowDownloadDesc: 'Luba vaatajatel algfail alla laadida',
  showTranscript: 'Näita transkriptsiooni',
  showTranscriptDesc: 'Näita transkriptsiooni pleieri all',
  showChapters: 'Näita peatükke',
  showChaptersDesc: 'Näita peatükkide loendit pleieri kõrval',
  showComments: 'Näita kommentaare',
  showCommentsDesc: 'Luba vaatajatel kommenteerida',
};

export default videoSettings;
