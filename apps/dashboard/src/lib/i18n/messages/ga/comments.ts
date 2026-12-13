import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Tráchtanna',
  count: {
    one: '{count} trácht',
    two: '{count} thrácht',
    few: '{count} thrácht',
    many: '{count} dtrácht',
    other: '{count} trácht',
  },
  sort: 'Sórtáil tráchtanna',
  sortNewest: 'Na cinn is nua ar dtús',
  sortOldest: 'Na cinn is sine ar dtús',
  sortTimeline: 'De réir ama san fhíseán',
  placeholder: 'Cuir trácht leis…',
  send: 'Seol trácht',
  attachTime: 'Ceangail an t-am {time}',
  detachTime: 'Bain an t-am {time}',
  seekTo: 'Seinn ó {time}',
  commentingAs: 'Ag trácht mar {name}',
  changeIdentity: 'Athraigh',
  empty: 'Níl tráchtanna ann fós',
  emptyHint: 'Cuir tús leis an gcomhrá. Is féidir leat tagairt do nóiméad san fhíseán i do thrácht.',
  loadFailed: 'Níorbh fhéidir na tráchtanna a lódáil',
  sendFailed: 'Níor seoladh do thrácht. Tá an téacs anseo fós.',
  sent: 'Trácht foilsithe',
  shortcutHint: 'Ctrl + Enter le seoladh',
  name: 'Ainm',
  email: 'Ríomhphost',
  invalidEmail: 'Cuir isteach seoladh ríomhphoist bailí.',
  markers: {
    one: '{count} trácht anseo',
    two: '{count} thrácht anseo',
    few: '{count} thrácht anseo',
    many: '{count} dtrácht anseo',
    other: '{count} trácht anseo',
  },
  subset: {
    one: 'Tá na tráchtanna is déanaí le feiceáil ({shown} as {count}). Ní dhéantar ach iad sin a shórtáil.',
    two: 'Tá na tráchtanna is déanaí le feiceáil ({shown} as {count}). Ní dhéantar ach iad sin a shórtáil.',
    few: 'Tá na tráchtanna is déanaí le feiceáil ({shown} as {count}). Ní dhéantar ach iad sin a shórtáil.',
    many: 'Tá na tráchtanna is déanaí le feiceáil ({shown} as {count}). Ní dhéantar ach iad sin a shórtáil.',
    other: 'Tá na tráchtanna is déanaí le feiceáil ({shown} as {count}). Ní dhéantar ach iad sin a shórtáil.',
  },
};

export default comments;
