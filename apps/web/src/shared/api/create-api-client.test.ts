// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseApiMode } from './config';
import { createApiClient } from './create-api-client';
import { InvalidConfigError, MockApiUnavailableError } from './errors';
import { HttpApiClient } from './http-api-client';

describe('parseApiMode', () => {
  it('defaults to mock when NEXT_PUBLIC_API_MODE is unset or empty', () => {
    expect(parseApiMode(undefined)).toBe('mock');
    expect(parseApiMode('')).toBe('mock');
  });

  it('accepts mock and live', () => {
    expect(parseApiMode('mock')).toBe('mock');
    expect(parseApiMode('live')).toBe('live');
  });

  it('rejects anything else with a typed error', () => {
    expect(() => parseApiMode('staging')).toThrow(InvalidConfigError);
  });
});

describe('createApiClient', () => {
  it('returns an HTTP client in mock mode (answered by the mock service worker)', () => {
    expect(createApiClient('mock')).toBeInstanceOf(HttpApiClient);
  });

  it('returns an HTTP client in live mode (the NestJS API behind the same-origin /api proxy)', () => {
    expect(createApiClient('live')).toBeInstanceOf(HttpApiClient);
  });
});

describe('a live build (D58)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('never loads the mock API, even through a mock-mode client', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_MODE', 'live');
    const client = createApiClient('mock');
    await expect(client.health()).rejects.toBeInstanceOf(MockApiUnavailableError);
  });
});
