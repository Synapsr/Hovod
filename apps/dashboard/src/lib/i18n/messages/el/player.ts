import type { Messages } from '../../types.js';

const player: Messages<'player'> = {
  videoPlayer: 'Πρόγραμμα αναπαραγωγής βίντεο',
  play: 'Αναπαραγωγή',
  pause: 'Παύση',
  mute: 'Σίγαση',
  unmute: 'Ενεργοποίηση ήχου',
  disableSubtitles: 'Απενεργοποίηση υποτίτλων',
  enableSubtitles: 'Ενεργοποίηση υποτίτλων',
  videoQuality: 'Ποιότητα βίντεο',
  auto: 'Αυτόματα',
  fullscreen: 'Πλήρης οθόνη',
  exitFullscreen: 'Έξοδος από πλήρη οθόνη',
  seek: 'Μετάβαση σε σημείο',
  cannotLoad: 'Δεν είναι δυνατή η φόρτωση του βίντεο',
  subtitles: 'Υπότιτλοι',
  replay: 'Επανάληψη αναπαραγωγής',
  retry: 'Επανάληψη',
  reconnecting: 'Επανασύνδεση…',
};

export default player;
