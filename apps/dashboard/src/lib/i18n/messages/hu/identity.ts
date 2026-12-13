import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Mielőtt folytatja',
  emailHint: 'Az e-mail-címét csak a profilképéhez használjuk, soha nem osztjuk meg.',
  continue: 'Folytatás',
};

export default identity;
