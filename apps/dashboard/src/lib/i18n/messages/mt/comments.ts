import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kummenti',
  count: {
    one: '{count} kumment',
    two: '{count} kummenti',
    few: '{count} kummenti',
    many: '{count}-il kumment',
    other: '{count} kumment',
  },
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
  markers: {
    one: '{count} kumment hawn',
    two: '{count} kummenti hawn',
    few: '{count} kummenti hawn',
    many: '{count}-il kumment hawn',
    other: '{count} kumment hawn',
  },
  subset: {
    one: 'Qed jintwerew l-aħħar kummenti ({shown} minn {count}). L-ordni tapplika għal dawn biss.',
    two: 'Qed jintwerew l-aħħar kummenti ({shown} minn {count}). L-ordni tapplika għal dawn biss.',
    few: 'Qed jintwerew l-aħħar kummenti ({shown} minn {count}). L-ordni tapplika għal dawn biss.',
    many: 'Qed jintwerew l-aħħar kummenti ({shown} minn {count}). L-ordni tapplika għal dawn biss.',
    other: 'Qed jintwerew l-aħħar kummenti ({shown} minn {count}). L-ordni tapplika għal dawn biss.',
  },
};

export default comments;
