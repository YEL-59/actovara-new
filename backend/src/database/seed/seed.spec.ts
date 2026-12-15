import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { hashPassword, verifyPassword } from '../../common/password';
import { GLOBAL_TYPES } from './catalogue';
import { demoAllowed, demoPassword } from './policy';

const local = 'postgresql://u:p@localhost:5432/db';

describe('demo data policy', () => {
  it.each(['development', 'test'])('allows a local database in %s', (env) => {
    expect(demoAllowed(env, local)).toBe(true);
  });

  it.each([undefined, '', 'production', 'staging', 'Development'])('refuses NODE_ENV=%s', (env) => {
    expect(demoAllowed(env, local)).toBe(false);
  });

  it.each(['postgresql://u:p@db.internal:5432/db', 'postgresql://u:p@203.0.113.10/db', 'not a url'])('refuses %s', (url) => {
    expect(demoAllowed('development', url)).toBe(false);
  });

  it('allows production only with the explicit override and a local database', () => {
    expect(demoAllowed('production', local, true)).toBe(true);
    expect(demoAllowed('production', 'postgresql://u:p@203.0.113.10/db', true)).toBe(false);
    expect(demoAllowed('production', local)).toBe(false);
  });

  it('has no built-in password and refuses a weak one', () => {
    expect(demoPassword(undefined)).toBeNull();
    for (const weak of ['123456789012', 'password1234', 'onlyletterslong']) expect(() => demoPassword(weak)).toThrow(/SEED_DEMO_PASSWORD/);
    expect(() => demoPassword('short1')).not.toThrow(/short1/);
  });

  it('keeps no password literal in the seed code', () => {
    for (const file of readdirSync(__dirname).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))) {
      expect(readFileSync(join(__dirname, file), 'utf8')).not.toMatch(/password(Hash)?\s*[:=]\s*['"`]/i);
    }
  });

  it('stores passwords as Argon2id', async () => {
    const stored = await hashPassword('a-long-test-passphrase-9');
    expect(stored.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(stored, 'a-long-test-passphrase-9')).toBe(true);
    expect(await verifyPassword(stored, 'something-else-entirely-9')).toBe(false);
  });
});

describe('global catalogue', () => {
  const codes = GLOBAL_TYPES.map((t) => t.code);

  it('matches the frontend catalogue', () => {
    const frontend = readFileSync(join(__dirname, '../../../../frontend/src/mocks/seed.ts'), 'utf8');
    const block = frontend.slice(frontend.indexOf('const TYPE_SEEDS'), frontend.indexOf('/* -------------------------------- Properties'));
    const rows = [...block.matchAll(/^\s*\['(\w+)', '([^']+)'/gm)].map((m) => `${m[1]}|${m[2]}`);
    expect(GLOBAL_TYPES.map((t) => `${t.code}|${t.name}`)).toEqual(rows);
  });

  it('includes HMO Licence and leaves out Right to Rent, Selective Licence and penalty amounts', () => {
    expect(codes).toContain('HMO');
    expect(JSON.stringify(GLOBAL_TYPES)).not.toMatch(/right to rent|selective|penalt|£/i);
  });
});
