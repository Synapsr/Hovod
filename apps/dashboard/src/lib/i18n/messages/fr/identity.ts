import type { Messages } from '../../types.js';

const identity: Messages<'identity'> = {
  beforeContinue: 'Avant de continuer',
  emailHint: "Votre e-mail est uniquement utilisé pour votre avatar, il n'est jamais partagé.",
  continue: 'Continuer',
};

export default identity;
