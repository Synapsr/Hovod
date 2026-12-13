import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Tráchtanna',
  count_one: '{count} trácht',
  count_other: 'Líon na dtráchtanna: {count}',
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
  markers_one: '{count} trácht anseo',
  markers_other: 'Tráchtanna anseo: {count}',
  subset: 'Tá na tráchtanna is déanaí le feiceáil ({shown} as {total}). Ní dhéantar ach iad sin a shórtáil.',
};

export default comments;
