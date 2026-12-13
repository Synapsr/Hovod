import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Plejer tal-vidjow',
  play: 'Doqq',
  pause: 'Issospendi',
  mute: 'Itfi l-ħoss',
  unmute: 'Ixgħel il-ħoss',
  volume: 'Volum',
  disableSubtitles: 'Itfi s-sottotitli',
  enableSubtitles: 'Ixgħel is-sottotitli',
  videoQuality: 'Kwalità tal-vidjow',
  quality: 'Kwalità',
  auto: 'Awtomatiku',
  speed: 'Veloċità tad-daqq',
  speedShort: 'Veloċità',
  normalSpeed: 'Normali',
  settings: 'Issettjar',
  pictureInPicture: 'Stampa fi stampa',
  exitPictureInPicture: 'Oħroġ minn stampa fi stampa',
  fullscreen: 'Skrin sħiħ',
  exitFullscreen: 'Oħroġ mill-iskrin sħiħ',
  seek: 'Mur f’punt ieħor',
  seekValue: '{time} minn {duration}',
  cannotLoad: 'Il-vidjow ma jistax jitgħabba',
  subtitles: 'Sottotitli',
  replay: 'Erġa’ doqq',
  retry: 'Erġa’ pprova',
  reconnecting: 'Qed jerġa’ jaqbad…',
};

export default player;
