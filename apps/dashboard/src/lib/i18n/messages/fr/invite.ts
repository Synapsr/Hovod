import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Vous avez été invité',
  joinOrg: 'Rejoindre {org} sur Hovod',
  invitedAs: 'Invitation pour {email}',
  accept: 'Accepter l’invitation',
  accepting: 'Adhésion...',
  createAccountHint: 'Choisissez un nom et un mot de passe pour créer votre compte.',
  signInHint: 'Vous avez déjà un compte Hovod — accepter y ajoutera cette organisation.',
  invalid: 'Cette invitation est invalide ou a expiré.',
  loading: 'Chargement de l’invitation...',
  failedAccept: 'Échec de l’acceptation de l’invitation',
};

export default invite;
