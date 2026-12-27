export function getFriendlyAuthError(error: any, fallback: string): string {
  const code = String(error?.code || '');
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact an administrator.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your connection and try again.';
    case 'auth/requires-recent-login':
      return 'For security reasons, please sign out and sign in again before making this change.';
    case 'auth/email-already-in-use':
      return 'That email address is already associated with another account.';
    case 'auth/weak-password':
      return 'Please choose a stronger password.';
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code':
      return 'This password reset link is invalid or has expired. Please request a new one.';
    case 'permission-denied':
      return 'You do not have permission to perform this action.';
    default: {
      const msg = typeof error?.message === 'string' ? error.message.trim() : '';
      if (!msg || /firebase|firestore|auth\//i.test(msg)) {
        return fallback;
      }
      return msg;
    }
  }
}
