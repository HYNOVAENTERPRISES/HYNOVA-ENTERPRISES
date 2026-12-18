import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  initializeAuth,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
  signOut
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Reuse existing Firebase app instance if already initialized.
const configuredFirebase = {
  ...firebaseConfig,
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId
};
const app = getApps().length === 0 ? initializeApp(configuredFirebase) : getApp();
export const auth = initializeAuth(app, {
  persistence: inMemoryPersistence,
  popupRedirectResolver: browserPopupRedirectResolver
});

// GoogleAuthProvider's default OAuth request is limited to identity scopes:
// openid, email, and profile. Add any future API scope only at its point of use.
const provider = new GoogleAuthProvider();
provider.setCustomParameters({
  prompt: 'select_account'
});

// In-memory access token cache; never stored in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let isSigningIn = false;

// Initialize auth state listener. Call this on app load.
export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (onAuthSuccess) {
        onAuthSuccess(user, cachedAccessToken);
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) {
        onAuthFailure();
      }
    }
  });
};

// Must be called from a button click or user interaction.
export const googleSignIn = async (): Promise<{ user: User; accessToken: string; idToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to get Google OAuth access token from Firebase Auth credential');
    }

    cachedAccessToken = credential.accessToken;
    return {
      user: result.user,
      accessToken: cachedAccessToken,
      idToken: await result.user.getIdToken()
    };
  } catch (error: any) {
    console.error('HYNOVA Google Identity Sign In Error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};


export const signInWithCustomerEmail = async (email: string, password: string) => {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
};

const accountActionSettings = (route: '/login' | '/register') => ({
  url: new URL(route, window.location.origin).toString(),
  handleCodeInApp: false
});

export const createCustomerEmailAccount = async (
  email: string,
  password: string,
  displayName: string
) => {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateProfile(result.user, { displayName: displayName.trim() });
  await sendEmailVerification(result.user, accountActionSettings('/register'));
  return result.user;
};

export const sendCustomerPasswordReset = async (email: string) => {
  await sendPasswordResetEmail(auth, email.trim(), accountActionSettings('/login'));
};

export const resendCustomerVerificationEmail = async (user: User) => {
  await sendEmailVerification(user, accountActionSettings('/register'));
};

export const refreshCurrentFirebaseUser = async () => {
  const user = auth.currentUser;
  if (!user) return null;
  await user.reload();
  return auth.currentUser;
};

export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const setAccessTokenManually = (token: string | null) => {
  cachedAccessToken = token;
};

export const logout = async () => {
  await signOut(auth);
  cachedAccessToken = null;
};
