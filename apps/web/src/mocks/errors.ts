/** The mock API was started outside a browser (it needs a service worker). */
export class NotInBrowserError extends Error {
  constructor() {
    super('The mock API can only run in a browser.');
    this.name = 'NotInBrowserError';
  }
}
