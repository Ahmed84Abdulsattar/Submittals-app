import { describe, expect, it } from 'vitest';
import { MemoryStateStore } from '../memory-state.store';
import { TokenCipher } from '../token-cipher';
import { DeviceCodeSignIn } from './device-code-sign-in';
import { EntraClient } from './entra-client';
import { FakeGraphTenant } from './fake-graph.fixture';
import { DelegatedTokenProvider } from './token-providers';

function setup() {
  const tenant = new FakeGraphTenant();
  const state = new MemoryStateStore();
  const entra = new EntraClient(tenant.fetch, tenant.tenantId, tenant.clientId, null);
  const tokens = new DelegatedTokenProvider(entra, state, new TokenCipher('k'.repeat(40)));
  const scheduled: (() => void)[] = [];
  let now = 0;
  const signIn = new DeviceCodeSignIn(entra, tokens, (task) => scheduled.push(task), () => now);
  return { tenant, signIn, tokens, scheduled, advance: (ms: number) => (now += ms) };
}

describe('DeviceCodeSignIn', () => {
  it('shows the code, stays pending until the admin approves, then stores the refresh token', async () => {
    const { tenant, signIn, tokens } = setup();
    expect((await signIn.status()).state).toBe('SIGNED_OUT');
    const challenge = await signIn.start();
    expect(challenge.userCode).toBe('ABCD1234');
    await signIn.pollOnce();
    expect(await signIn.status()).toMatchObject({ state: 'PENDING', challenge: { userCode: 'ABCD1234' } });
    tenant.approveDeviceCode();
    await signIn.pollOnce();
    expect((await signIn.status()).state).toBe('SIGNED_IN');
    expect(await tokens.hasRefreshToken()).toBe(true);
  });

  it('keeps polling on a schedule while pending', async () => {
    const { signIn, scheduled } = setup();
    await signIn.start();
    expect(scheduled).toHaveLength(1);
    await signIn.pollOnce();
    expect(scheduled).toHaveLength(2);
  });

  it('expires when the admin never signs in', async () => {
    const { signIn, advance } = setup();
    await signIn.start();
    advance(901_000);
    await signIn.pollOnce();
    expect((await signIn.status()).state).toBe('EXPIRED');
  });
});
