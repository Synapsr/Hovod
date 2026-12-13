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
  passwordHint: '{email} a déjà un compte Hovod. Saisissez son mot de passe pour rejoindre l’organisation.',
  passwordOf: 'Mot de passe de {email}',
  wrongPassword: 'Mot de passe incorrect pour ce compte.',
  otherAccount: 'Vous êtes connecté en tant que {current}. Accepter connectera ce navigateur avec le compte {invited}.',
  loadFailed: 'L’invitation n’a pas pu être chargée. Vérifiez votre connexion et réessayez.',
};

export default invite;
