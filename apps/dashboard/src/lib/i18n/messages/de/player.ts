import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Videoplayer',
  play: 'Wiedergabe',
  pause: 'Pause',
  mute: 'Stummschalten',
  unmute: 'Ton einschalten',
  disableSubtitles: 'Untertitel deaktivieren',
  enableSubtitles: 'Untertitel aktivieren',
  videoQuality: 'Videoqualität',
  auto: 'Auto',
  fullscreen: 'Vollbild',
  exitFullscreen: 'Vollbild beenden',
  seek: 'Suchen',
  cannotLoad: 'Dieses Video kann nicht geladen werden',
  subtitles: 'Untertitel',
  replay: 'Erneut abspielen',
  retry: 'Erneut versuchen',
  reconnecting: 'Verbindung wird wiederhergestellt…',
};

export default player;
