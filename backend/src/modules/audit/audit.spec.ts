import { auditSnapshot } from './audit.service';
import { requestInfo } from './request-info';

describe('audit snapshot', () => {
  it('removes secrets at any depth and keeps the rest', () => {
    const result = auditSnapshot({
      name: 'Ann',
      passwordHash: 'x',
      tokenHint: 'abc123',
      nested: { tokenHash: 'y', csrfSecret: 'z', list: [{ password: 'p', role: 'manager' }] },
      at: new Date('2026-12-05T10:00:00Z'),
    });
    expect(result).toEqual({
      name: 'Ann',
      passwordHash: '[redacted]',
      tokenHint: 'abc123',
      nested: { tokenHash: '[redacted]', csrfSecret: '[redacted]', list: [{ password: '[redacted]', role: 'manager' }] },
      at: '2026-12-05T10:00:00.000Z',
    });
  });
});

describe('request information', () => {
  it('takes the address and request id', () => {
    expect(requestInfo({ ip: '203.0.113.5', id: 'req-1' } as never)).toEqual({ ip: '203.0.113.5', requestId: 'req-1' });
  });
});
