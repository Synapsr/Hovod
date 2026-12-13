import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Plejer tal-vidjow',
  play: 'Doqq',
  pause: 'Issospendi',
  mute: 'Itfi l-ħoss',
  unmute: 'Ixgħel il-ħoss',
  disableSubtitles: 'Itfi s-sottotitli',
  enableSubtitles: 'Ixgħel is-sottotitli',
  videoQuality: 'Kwalità tal-vidjow',
  auto: 'Awtomatiku',
  fullscreen: 'Skrin sħiħ',
  exitFullscreen: 'Oħroġ mill-iskrin sħiħ',
  seek: 'Mur f’punt ieħor',
  cannotLoad: 'Il-vidjow ma jistax jitgħabba',
  subtitles: 'Sottotitli',
  replay: 'Erġa’ doqq',
  retry: 'Erġa’ pprova',
  reconnecting: 'Qed jerġa’ jaqbad…',
};

export default player;
