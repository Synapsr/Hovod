import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Se connecter',
  signUp: "S'inscrire",
  createAccount: 'Créer un compte',
  createYourAccount: 'Créez votre compte',
  signingIn: 'Connexion...',
  creatingAccount: 'Création du compte...',
  enterCredentials: 'Entrez vos identifiants pour continuer',
  startManaging: 'Commencez à gérer vos vidéos',
  name: 'Nom',
  yourName: 'Votre nom',
  email: 'E-mail',
  emailPlaceholder: 'vous@exemple.com',
  password: 'Mot de passe',
  yourPassword: 'Votre mot de passe',
  minChars: 'Min. 8 caractères',
  noAccount: "Vous n'avez pas de compte ?",
  haveAccount: 'Vous avez déjà un compte ?',
  orgName: 'Nom de l’organisation',
  orgNamePlaceholder: 'Acme SAS',
  signupCloudSubtitle: 'Créez votre compte et choisissez un forfait. Vous serez redirigé vers notre prestataire de paiement pour finaliser.',
  continueToPayment: 'Continuer vers le paiement',
  redirectingToPayment: 'Redirection vers le paiement...',
  forgotPassword: 'Mot de passe oublié ?',
};

export default auth;
