import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kummenti',
  count_one: '{count} kumment',
  count_other: 'Għadd ta’ kummenti: {count}',
  sort: 'Ordna l-kummenti',
  sortNewest: 'L-aktar ġodda l-ewwel',
  sortOldest: 'L-eqdem l-ewwel',
  sortTimeline: 'Skont il-ħin fil-vidjow',
  placeholder: 'Żid kumment…',
  send: 'Ibgħat il-kumment',
  attachTime: 'Żid il-ħin {time}',
  detachTime: 'Neħħi l-ħin {time}',
  seekTo: 'Doqq minn {time}',
  commentingAs: 'Qed tikkummenta bħala {name}',
  changeIdentity: 'Ibdel',
  empty: 'Għad m’hemmx kummenti',
  emptyHint: 'Ibda d-diskussjoni. Il-kumment tiegħek jista’ jirreferi għal mument fil-vidjow.',
  loadFailed: 'Il-kummenti ma setgħux jitgħabbew',
  sendFailed: 'Il-kumment tiegħek ma ntbagħatx. It-test għadu hawn.',
  sent: 'Il-kumment ġie ppubblikat',
  shortcutHint: 'Ctrl + Enter biex tibgħat',
  name: 'Isem',
  email: 'Indirizz elettroniku',
  invalidEmail: 'Daħħal indirizz elettroniku validu.',
  markers_one: '{count} kumment hawn',
  markers_other: 'Kummenti hawn: {count}',
  subset: 'Qed jintwerew l-aħħar kummenti ({shown} minn {total}). L-ordni tapplika għal dawn biss.',
};

export default comments;
