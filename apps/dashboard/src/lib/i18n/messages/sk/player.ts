import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoprehrávač',
  play: 'Prehrať',
  pause: 'Pozastaviť',
  mute: 'Stlmiť',
  unmute: 'Zrušiť stlmenie',
  disableSubtitles: 'Vypnúť titulky',
  enableSubtitles: 'Zapnúť titulky',
  videoQuality: 'Kvalita videa',
  auto: 'Automaticky',
  fullscreen: 'Celá obrazovka',
  exitFullscreen: 'Ukončiť celú obrazovku',
  seek: 'Posunúť čas',
  cannotLoad: 'Toto video sa nedá načítať',
  subtitles: 'Titulky',
  replay: 'Prehrať znova',
  retry: 'Skúsiť znova',
  reconnecting: 'Opätovné pripájanie…',
};

export default player;
