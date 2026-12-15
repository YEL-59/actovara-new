import { apiBaseUrl, validateEnv } from '../config/env';
import { maskUrl } from './logging';
import { toErrorSources } from './validation.pipe';

describe('configuration', () => {
  const url = 'postgresql://user:secret@localhost:5432/db';

  it('applies defaults', () => {
    expect(validateEnv({ DATABASE_URL: url })).toMatchObject({ PORT: 5000, HOST: '127.0.0.1', LOG_LEVEL: 'info', FILE_STORAGE_DIR: 'storage' });
    expect(apiBaseUrl(validateEnv({ DATABASE_URL: url }))).toBe('http://localhost:5000/api');
  });

  it('requires FILE_SIGNING_SECRET in staging and production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production', DATABASE_URL: url })).toThrow(/FILE_SIGNING_SECRET/);
    expect(() => validateEnv({ NODE_ENV: 'staging', DATABASE_URL: url, FILE_SIGNING_SECRET: 'short' })).toThrow(/FILE_SIGNING_SECRET/);
    expect(validateEnv({ NODE_ENV: 'production', DATABASE_URL: url, FILE_SIGNING_SECRET: 'a'.repeat(32) }).FILE_SIGNING_SECRET).toBe('a'.repeat(32));
  });

  it('rejects a missing or wrong database URL without echoing it', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://user:secret@host/db' })).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://user:secret@host/db' })).not.toThrow(/secret/);
  });
});

describe('log masking', () => {
  it.each([
    ['/api/public/share/abc123', '/api/public/share/[redacted]'],
    ['/api/public/action-links/abc123/files/f1', '/api/public/action-links/[redacted]/files/f1'],
    ['/api/auth/tokens/abc123?type=invite', '/api/auth/tokens/[redacted]?type=invite'],
    ['/api/files/abc.def', '/api/files/[redacted]'],
    ['/api/public/unsubscribe/abc', '/api/public/unsubscribe/[redacted]'],
    ['/api/actions/act-1/files/f1', '/api/actions/act-1/files/[redacted]'],
    ['/api/properties/p1', '/api/properties/p1'],
  ])('masks %s', (input, expected) => {
    expect(maskUrl(input)).toBe(expected);
  });
});

describe('validation errors', () => {
  it('names nested fields', () => {
    const errors = [{ property: 'address', children: [{ property: 'postcode', constraints: { x: 'Enter the postcode.' } }] }];
    expect(toErrorSources(errors)).toEqual([{ path: 'address.postcode', message: 'Enter the postcode.' }]);
  });
});
