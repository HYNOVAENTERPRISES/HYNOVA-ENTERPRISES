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
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  updatePassword,
  EmailAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
  signOut
} from 'firebase/auth';
// Use the Firebase project injected by the Cloudflare Pages build environment.
// This keeps Preview and Production authentication aligned with their own
// VITE_FIREBASE_* configuration instead of a hard-coded development project.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const requiredFirebaseConfig = ['apiKey', 'authDomain', 'projectId', 'appId', 'messagingSenderId'] as const;
const missingFirebaseConfig = requiredFirebaseConfig.filter((key) => !firebaseConfig[key]);
if (missingFirebaseConfig.length > 0) {
  throw new Error(`Missing Firebase build configuration: ${missingFirebaseConfig.join(', ')}. Check the Cloudflare Pages VITE_FIREBASE_* variables and rebuild.`);
}

// Reuse an existing default app only when it targets the same configured project.
const existingApp = getApps().find((candidate) => candidate.name === '[DEFAULT]');
if (existingApp && existingApp.options.projectId !== firebaseConfig.projectId) {
  throw new Error('Firebase app was initialized with a different project. Check for another Firebase initialization in the application.');
}
const app = existingApp || initializeApp(firebaseConfig);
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

export const emailPasswordSignIn = async (email: string, password: string): Promise<{ user: User; idToken: string }> => {
  const credential = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  return { user: credential.user, idToken: await credential.user.getIdToken() };
};

export const createEmailPasswordAccount = async (email: string, password: string): Promise<{ user: User; idToken: string }> => {
  const credential = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  return { user: credential.user, idToken: await credential.user.getIdToken() };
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


export const sendStaffInvitationSignInLink = async (email: string, continueUrl: string): Promise<void> => {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) throw new Error('Enter your HYNOVA work email first.');
  await sendSignInLinkToEmail(auth, normalizedEmail, { url: continueUrl, handleCodeInApp: true });
};

export const completeStaffInvitationSignInLink = async (email: string, link: string): Promise<{ user: User; idToken: string }> => {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !isSignInWithEmailLink(auth, link)) throw new Error('This is not a valid HYNOVA email sign-in link.');
  const credential = await signInWithEmailLink(auth, normalizedEmail, link);
  return { user: credential.user, idToken: await credential.user.getIdToken() };
};

export const sendStaffEmailVerification = async (continueUrl: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Sign in again before requesting email verification.');
  if (user.emailVerified) return;
  await sendEmailVerification(user, {
    url: continueUrl,
    handleCodeInApp: false
  });
  // This app intentionally uses in-memory Firebase persistence. Sign out after
  // sending so the user returns to a clean sign-in after completing verification.
  await signOut(auth);
  cachedAccessToken = null;
};

export const sendStaffPasswordReset = async (email: string): Promise<void> => {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) throw new Error('Enter your HYNOVA work email first.');
  await sendPasswordResetEmail(auth, normalizedEmail);
};

export const updateCurrentAccountPassword = async (currentPassword: string, newPassword: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('Your authenticated account could not be found. Sign in again.');
  if (newPassword.length < 12) throw new Error('Use a password with at least 12 characters.');
  const hasPasswordProvider = user.providerData.some((provider) => provider.providerId === 'password');
  if (hasPasswordProvider) {
    if (!currentPassword) throw new Error('Enter your current password to confirm this change.');
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
    return;
  }
  const credential = EmailAuthProvider.credential(user.email, newPassword);
  await linkWithCredential(user, credential);
};

export const getCurrentSignInMethods = (): string[] => {
  return auth.currentUser?.providerData.map((provider) => provider.providerId) || [];
};
