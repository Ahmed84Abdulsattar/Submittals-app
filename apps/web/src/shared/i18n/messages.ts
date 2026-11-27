/**
 * UI strings in UK English (brand tone of voice). The UI is English only (ADR-0004);
 * strings still live here, not in components, so wording is reviewed in one place.
 */
export const messages = {
  'app.name': 'Submittals',
  'app.skipToContent': 'Skip to main content',
  'nav.label': 'Main',
  'nav.dashboard': 'Dashboard',
  'nav.progress': 'Progress',
  'nav.register': 'Register',
  'nav.import': 'Import',
  'nav.issues': 'Issues',
  'nav.subcontractors': 'Subcontractors',
  'nav.users': 'Users',
  'placeholder.body': 'This screen is being built.',
  'api.mock': 'Demo mode: data is stored in this browser only',
  'api.live': 'Connected to the server',
  'api.unavailable': 'API unavailable',
  'api.mockShort': 'Demo',
  'api.liveShort': 'Live',
  'api.unavailableShort': 'Offline',
} as const;

export type MessageKey = keyof typeof messages;

export function t(key: MessageKey): string {
  return messages[key];
}
