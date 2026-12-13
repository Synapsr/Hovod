import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Réinitialiser votre mot de passe',
  forgotBody: 'Saisissez votre adresse e-mail et nous vous enverrons un lien de réinitialisation.',
  sendLink: 'Envoyer le lien',
  sending: 'Envoi...',
  sentTitle: 'Vérifiez votre boîte mail',
  sentBody: 'Si un compte existe pour {email}, un lien de réinitialisation est en route.',
  noEmailTitle: 'L’e-mail n’est pas configuré sur ce serveur',
  noEmailHint: 'La commande affiche un lien à usage unique valable une heure. Hovod lancé depuis les sources ? Utilisez node apps/api/dist/cli.js reset-password <email>.',
  resetTitle: 'Choisissez un nouveau mot de passe',
  newPassword: 'Nouveau mot de passe',
  confirmPassword: 'Confirmer le mot de passe',
  mismatch: 'Les deux mots de passe ne correspondent pas.',
  updateCta: 'Mettre à jour',
  updating: 'Mise à jour...',
  doneTitle: 'Mot de passe mis à jour',
  doneBody: 'Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.',
  invalidToken: 'Ce lien de réinitialisation est invalide ou a expiré.',
  backToSignIn: 'Retour à la connexion',
  noEmailBody: 'Ce serveur ne peut pas envoyer d’e-mails : le lien de réinitialisation doit venir de son administrateur, qui peut le créer avec cette commande :',
  noEmailYourEmail: 'Votre e-mail (complète la commande)',
  noEmailCommand: 'Commande pour l’administrateur du serveur',
  sentHelp: 'Rien après quelques minutes ? Vérifiez vos courriers indésirables ou essayez une autre adresse.',
  tryAnotherEmail: 'Utiliser une autre adresse',
  resetBody: 'Choisissez un nouveau mot de passe pour votre compte Hovod.',
  requestNewLink: 'Demander un nouveau lien',
};

export default password;
