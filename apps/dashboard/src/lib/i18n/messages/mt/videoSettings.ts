import type { Messages } from '../../types.js';

const videoSettings: Messages<'videoSettings'> = {
  title: 'Issettjar tal-vidjow',
  titleLabel: 'Titlu',
  description: 'Deskrizzjoni',
  descriptionPlaceholder: 'Żid deskrizzjoni...',
  publicPage: 'Paġna pubblika',
  allowDownload: 'Ħalli t-tniżżil',
  allowDownloadDesc: 'Ħalli lit-telespettaturi jniżżlu l-fajl oriġinali',
  showTranscript: 'Uri t-traskrizzjoni',
  showTranscriptDesc: 'Uri t-traskrizzjoni taħt il-plejer',
  showChapters: 'Uri l-kapitli',
  showChaptersDesc: 'Uri l-lista tal-kapitli ħdejn il-plejer',
  showComments: 'Uri l-kummenti',
  showCommentsDesc: 'Ħalli lit-telespettaturi jiktbu kummenti',
};

export default videoSettings;
