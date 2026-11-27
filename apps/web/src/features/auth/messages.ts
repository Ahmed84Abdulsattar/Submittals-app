/** Wording of sign-in and change password (UK English, ADR-0004). */
export const authMessages = {
  login: {
    title: 'Sign in',
    intro: 'Use the account your administrator created for you.',
    email: 'Email',
    password: 'Password',
    submit: 'Sign in',
    tagline: 'Submittals for every Innovo project, in one register',
    emailRequired: 'Enter your e-mail address.',
    emailInvalid: 'Enter a valid e-mail address.',
    passwordRequired: 'Enter your password.',
    invalidCredentials: 'Wrong e-mail or password.',
    accountLocked:
      'This account is locked after too many failed attempts. Try again in 15 minutes, or ask an administrator to reset your password.',
    failed: 'We could not sign you in. Check your connection and try again.',
    tooManyAttempts: 'Too many sign-in attempts from this connection. Wait a few minutes, then try again.',
    serverUnavailable: 'The Submittals server is not answering. Try again in a minute.',
    demoTitle: 'Demo accounts',
    demoNote: 'Demo mode only. Each account has a different role.',
  },
  change: {
    title: 'Change password',
    forcedTitle: 'Choose your own password',
    forcedIntro:
      'You signed in with a temporary password. Choose a new one to continue; it is the only thing you can do until then.',
    intro: 'Your new password replaces the current one.',
    current: 'Current password',
    next: 'New password',
    confirm: 'Confirm new password',
    submit: 'Save password',
    currentRequired: 'Enter your current password.',
    mismatch: 'The two passwords do not match.',
    same: 'Choose a password different from the current one.',
    wrongCurrent: 'The current password is wrong.',
    failed: 'The password could not be changed. Check your connection and try again.',
    saved: 'Password changed',
  },
  checklist: {
    title: 'Password requirements',
    met: 'met',
    notMet: 'not met',
  },
} as const;
