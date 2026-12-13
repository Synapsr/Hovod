import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Seinnteoir físe',
  play: 'Seinn',
  pause: 'Cuir ar sos',
  mute: 'Balbhaigh',
  unmute: 'Cuir an fhuaim ar siúl',
  volume: 'Airde fuaime',
  disableSubtitles: 'Múch na fotheidil',
  enableSubtitles: 'Cuir na fotheidil ar siúl',
  videoQuality: 'Cáilíocht físe',
  quality: 'Cáilíocht',
  auto: 'Uathoibríoch',
  speed: 'Luas athsheinm',
  speedShort: 'Luas',
  normalSpeed: 'Gnáthluas',
  settings: 'Socruithe',
  pictureInPicture: 'Pictiúr i bpictiúr',
  exitPictureInPicture: 'Scoir den mhód pictiúr i bpictiúr',
  fullscreen: 'Lánscáileán',
  exitFullscreen: 'Scoir den lánscáileán',
  seek: 'Bog san fhíseán',
  seekValue: '{time} as {duration}',
  cannotLoad: 'Ní féidir an físeán a lódáil',
  subtitles: 'Fotheidil',
  replay: 'Seinn arís',
  retry: 'Bain triail eile as',
  reconnecting: 'Á athcheangal…',
};

export default player;
