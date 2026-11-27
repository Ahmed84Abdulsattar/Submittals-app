/** Thrown when a hook is used outside the provider it depends on (a programming error). */
export class MissingProviderError extends Error {
  constructor(provider: string) {
    super(`${provider} is missing above this component.`);
    this.name = 'MissingProviderError';
  }
}
