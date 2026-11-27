/** Wording of the session guard and the user menu (UK English, ADR-0004). */
export const sessionMessages = {
  checking: 'Checking your session',
  loadFailedTitle: 'We could not check your session',
  loadFailedMessage: 'Check your connection and try again.',
  /** WCAG 2.5.3: the name starts with the visible text (name, role). */
  userMenuLabel: (name: string, role: string) => `${name}, ${role}, account menu`,
  changePassword: 'Change password',
  logOut: 'Sign out',
  logOutFailed: 'You could not be signed out. Try again.',
} as const;
