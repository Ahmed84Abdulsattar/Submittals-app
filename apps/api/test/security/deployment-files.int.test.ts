import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * OWASP A05 Security misconfiguration, in the deployment files (no database needed): the development database is
 * reachable from this machine only and pinned, every production container is capped, Caddy runs without privileges,
 * and Caddy's body limit lets the largest real upload through.
 */
const REPO = resolve(import.meta.dirname, '../../../..');
const read = (file: string): string => readFileSync(resolve(REPO, file), 'utf8').replace(/\r/g, '');

/** The lines of one service block of a compose file (indented under `services:`). */
function service(compose: string, name: string): string {
  return new RegExp(`\\n {2}${name}:\\n((?: {4}.*\\n|\\s*\\n)+)`).exec(compose)?.[1] ?? '';
}

describe('deployment files', () => {
  it('the development database listens on this machine only and its image is pinned by digest', () => {
    const postgres = service(read('docker-compose.yml'), 'postgres');
    expect(postgres).toMatch(/image: postgres:16-alpine@sha256:[0-9a-f]{64}/);
    const ports = [...(/ports:\n((?:\s+- .+\n)+)/.exec(postgres)?.[1] ?? '').matchAll(/- '?([^'\n]+)'?/g)].map((m) => m[1] ?? '');
    expect(ports.length).toBeGreaterThan(0);
    for (const port of ports) expect(port).toMatch(/^127\.0\.0\.1:/);
  });

  it('every long-running production container has a memory and a process cap, except the database', () => {
    const compose = read('docker-compose.prod.yml');
    expect(compose).toMatch(/x-node-limits: &node-limits\n {2}mem_limit: \S+\n {2}pids_limit: \d+/);
    expect(compose).toMatch(/x-runtime: &runtime\n {2}<<: \[[^\]]*\*node-limits[^\]]*\]/);
    for (const name of ['web', 'caddy']) {
      expect(service(compose, name), name).toMatch(/mem_limit: \S+/);
      expect(service(compose, name), name).toMatch(/pids_limit: \d+/);
    }
  });

  it('Caddy and PostgreSQL run without privileges they do not need', () => {
    const compose = read('docker-compose.prod.yml');
    const caddy = service(compose, 'caddy');
    expect(caddy).toContain('<<: *hardening');
    expect(caddy).toContain('cap_add: [NET_BIND_SERVICE]');
    expect(compose).toMatch(/x-hardening: &hardening\n {2}read_only: true\n[\s\S]*?cap_drop: \[ALL\]\n {2}security_opt: \[no-new-privileges:true\]/);
    const postgres = service(compose, 'postgres');
    expect(postgres).toContain('cap_drop: [ALL]');
    expect(postgres).toContain('security_opt: [no-new-privileges:true]');
  });

  it("Caddy's body limit lets a 50 MiB attachment and its multipart overhead through", () => {
    const maxSize = /max_size (\d+)MiB/.exec(read('docker/caddy/Caddyfile'))?.[1];
    expect(maxSize).toBeDefined();
    expect(Number(maxSize) * 1024 * 1024).toBeGreaterThan(50 * 1024 * 1024 + 64 * 1024);
  });
});
