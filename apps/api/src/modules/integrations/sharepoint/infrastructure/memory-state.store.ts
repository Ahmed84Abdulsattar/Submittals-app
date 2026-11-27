import type { IntegrationStateStore } from '../application/ports';

/** In-process key/value store: tests, and the fallback until the table exists. Not shared between processes. */
export class MemoryStateStore implements IntegrationStateStore {
  private readonly values = new Map<string, string>();

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.values.get(key) ?? null);
  }

  set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.values.delete(key);
    return Promise.resolve();
  }
}
