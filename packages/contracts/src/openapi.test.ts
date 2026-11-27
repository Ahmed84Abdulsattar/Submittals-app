import { describe, expect, it } from 'vitest';
import { ENDPOINTS } from './endpoints';
import { buildOpenApi } from './openapi';

const generated = `${JSON.stringify(buildOpenApi('1.0.0'), null, 2)}\n`;

describe('openapi.json', () => {
  it('is generated from the schemas (run `pnpm --filter @innovo/contracts openapi` after a contract change)', async () => {
    await expect(generated).toMatchFileSnapshot('../openapi.json');
  });

  it('lists every endpoint once with an access rule', () => {
    const keys = ENDPOINTS.map((e) => `${e.method} ${e.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    const doc = buildOpenApi('1.0.0') as {
      paths: Record<string, Record<string, { 'x-permission': string }>>;
    };
    for (const e of ENDPOINTS)
      expect(doc.paths[e.path]?.[e.method]?.['x-permission']).toBe(e.access);
  });
});
