/** Wording of the app-wide 404, error and server-unavailable screens (UK English, ADR-0004). */
export const feedbackMessages = {
  notFound: {
    eyebrow: 'Error 404',
    title: 'Page not found',
    message: 'This page does not exist. The link may be out of date, or the page has moved: check the address, or start again from the dashboard.',
    home: 'Go to the dashboard',
  },
  error: {
    eyebrow: 'Something went wrong',
    title: 'Something went wrong — try again',
    message: 'The page could not be shown. Trying again usually helps. If it keeps happening, send the reference below to the Technical Department.',
    retry: 'Try again',
    home: 'Go to the dashboard',
  },
  offline: {
    eyebrow: 'Server unavailable',
    title: 'We cannot reach the Submittals server',
    message: 'It may be restarting, or your connection may have dropped. Try again in a minute.',
    retry: 'Try again',
  },
  noAccess: {
    home: 'Go to the dashboard',
  },
  reference: 'Reference',
  copy: 'Copy reference',
  copied: 'Reference copied',
} as const;
