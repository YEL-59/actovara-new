import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Duplex } from 'node:stream';
import { BadRequestException, GoneException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { LocalFileStorage } from './file-storage';
import { contentDispositionHeader, detectMimeType, sanitizeFileName, validateUpload } from './file-type';
import {
  ClamdScanner,
  type ClamdStream,
  createMalwareScanner,
  EICAR_SIGNATURE,
  LocalDevScanner,
  parseClamdResponse,
  UnconfiguredScanner,
} from './scanner';
import { MAX_SIGNED_URL_TTL_SECONDS, signFileToken, verifyFileToken } from './signed-url';

const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x12, 0x00, 0x00, 0x00]), Buffer.from('WEBP'), Buffer.from('VP8 ')]);
const HEIC = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypheic'), Buffer.from([0, 0, 0, 0]), Buffer.from('mif1heic')]);
const HEIC_MIF1 = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypmif1'), Buffer.from([0, 0, 0, 0]), Buffer.from('avifheic')]);
const AVIF = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypmif1'), Buffer.from([0, 0, 0, 0]), Buffer.from('avifavis')]);
const PE_EXE = Buffer.from('MZ\x90\x00\x03\x00\x00\x00This program cannot be run in DOS mode.');
const ELF_BIN = Buffer.from('\x7fELF\x02\x01\x01\x00');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);

describe('file type detection and upload limits', () => {
  it.each([
    ['application/pdf', PDF],
    ['image/png', PNG],
    ['image/jpeg', JPG],
    ['image/webp', WEBP],
    ['image/heic', HEIC],
    ['image/heic', HEIC_MIF1],
  ] as const)('detects %s from magic bytes', (expected, sample) => {
    expect(detectMimeType(sample)).toBe(expected);
  });

  it.each([
    ['PE executable', PE_EXE],
    ['ELF binary', ELF_BIN],
    ['SVG', SVG],
    ['ZIP archive', ZIP],
    ['AVIF', AVIF],
    ['empty', Buffer.alloc(0)],
  ])('rejects %s as unsupported', (_label, sample) => {
    expect(detectMimeType(sample)).toBeNull();
  });

  it('rejects a renamed executable even when named .pdf or .jpg', () => {
    expect(() => validateUpload({ buffer: PE_EXE, originalName: 'gas-safety.pdf' }, 'document')).toThrow(BadRequestException);
    expect(() => validateUpload({ buffer: ELF_BIN, originalName: 'front.jpg' }, 'photo')).toThrow(BadRequestException);
    expect(() => validateUpload({ buffer: SVG, originalName: 'logo.png' }, 'photo')).toThrow(BadRequestException);
  });

  it('enforces profile type rules (photos reject PDF and HEIC)', () => {
    expect(validateUpload({ buffer: PDF, originalName: 'cert.pdf' }, 'document').mimeType).toBe('application/pdf');
    expect(validateUpload({ buffer: HEIC, originalName: 'photo.heic' }, 'document').mimeType).toBe('image/heic');
    expect(() => validateUpload({ buffer: PDF, originalName: 'cover.pdf' }, 'photo')).toThrow(BadRequestException);
    expect(() => validateUpload({ buffer: HEIC, originalName: 'cover.heic' }, 'photo')).toThrow(BadRequestException);
    expect(validateUpload({ buffer: WEBP, originalName: 'cover.webp' }, 'photo').mimeType).toBe('image/webp');
  });

  it('enforces size limits (20 MB documents, 5 MB photos)', () => {
    const over5Mb = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 1 - PNG.length)]);
    const over20Mb = Buffer.concat([PDF, Buffer.alloc(20 * 1024 * 1024 + 1 - PDF.length)]);
    expect(() => validateUpload({ buffer: over5Mb, originalName: 'big.png' }, 'photo')).toThrow(PayloadTooLargeException);
    expect(() => validateUpload({ buffer: over20Mb, originalName: 'big.pdf' }, 'document')).toThrow(PayloadTooLargeException);
    expect(() => validateUpload({ buffer: Buffer.alloc(0), originalName: 'empty.pdf' }, 'document')).toThrow(BadRequestException);
  });

  it('computes SHA-256 checksum and sanitizes filenames', () => {
    const validated = validateUpload({ buffer: PDF, originalName: '../../etc/passwd"evil\n.pdf' }, 'document');
    expect(validated.checksum).toBe(createHash('sha256').update(PDF).digest('hex'));
    expect(validated.name).toBe('passwdevil.pdf');
    expect(sanitizeFileName('..\\..\\weird\r\nname.png', 'image/png')).toBe('weirdname.png');
    expect(sanitizeFileName('', 'application/pdf')).toBe('file.pdf');
    expect(contentDispositionHeader('inline', 'gas "test";1.pdf')).toContain('inline; filename="gas _test__1.pdf"');
  });
});

describe('private file storage', () => {
  let root: string;
  let storage: LocalFileStorage;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'actovara-files-'));
    storage = new LocalFileStorage(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('uses organisation-scoped UUID paths and rejects traversal keys', () => {
    const orgId = randomUUID();
    const fileId = randomUUID();
    const key = storage.buildStorageKey(orgId, fileId);
    expect(key).toBe(`${orgId}/${fileId}`);
    expect(storage.resolveKey(key)).toBe(join(root, orgId, fileId));
    expect(() => storage.buildStorageKey('../other', fileId)).toThrow();
    expect(() => storage.resolveKey(`${orgId}/../../secret`)).toThrow();
  });

  it('writes exclusively, reads bytes back and removes cleanly', async () => {
    const key = storage.buildStorageKey(randomUUID(), randomUUID());
    await storage.write(key, PDF);
    await expect(storage.write(key, PDF)).rejects.toThrow();
    expect(await storage.read(key)).toEqual(PDF);
    await storage.remove(key);
    await expect(storage.read(key)).rejects.toThrow(NotFoundException);
    await expect(storage.remove(key)).resolves.toBeUndefined();
  });
});

describe('signed download tokens', () => {
  const secret = 'test-signing-secret-with-at-least-32-chars';
  const orgId = randomUUID();
  const fileId = randomUUID();

  it('verifies a signed token and rejects expiry or tampering', () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    const { token, expiresAt } = signFileToken({ orgId, fileId, disposition: 'inline', ttlSeconds: 300 }, secret, now);
    expect(expiresAt.toISOString()).toBe('2026-12-05T12:05:00.000Z');

    const claims = verifyFileToken(token, secret, new Date('2026-12-05T12:04:59.000Z'));
    expect(claims).toMatchObject({ orgId, fileId, disposition: 'inline' });

    expect(() => verifyFileToken(token, secret, new Date('2026-12-05T12:05:00.000Z'))).toThrow(GoneException);
    expect(() => verifyFileToken(`${token}x`, secret, now)).toThrow(NotFoundException);
    expect(() => verifyFileToken(token, `${secret}-wrong`, now)).toThrow(NotFoundException);
    expect(() => signFileToken({ orgId, fileId, disposition: 'inline', ttlSeconds: MAX_SIGNED_URL_TTL_SECONDS + 1 }, secret, now)).toThrow();
  });
});

describe('malware scanner', () => {
  const EICAR = Buffer.from(EICAR_SIGNATURE, 'ascii');

  it('parses clamd INSTREAM replies', () => {
    expect(parseClamdResponse('stream: OK\0')).toEqual({ status: 'clean' });
    expect(parseClamdResponse('stream: Win.Test.EICAR_HDB-1 FOUND\0')).toEqual({
      status: 'infected',
      signature: 'Win.Test.EICAR_HDB-1',
    });
    expect(parseClamdResponse('stream: Size limit exceeded ERROR\0')).toEqual({
      status: 'failed',
      reason: 'stream: Size limit exceeded ERROR',
    });
  });

  it('blocks EICAR in LocalDevScanner and fails closed in UnconfiguredScanner', async () => {
    const dev = new LocalDevScanner();
    expect(await dev.scan(PDF)).toEqual({ status: 'clean' });
    expect(await dev.scan(EICAR)).toEqual({ status: 'infected', signature: 'Eicar-Signature' });
    expect(await dev.scan(Buffer.concat([PDF, EICAR]))).toEqual({ status: 'infected', signature: 'Eicar-Signature' });

    const prodUnconfigured = new UnconfiguredScanner();
    expect((await prodUnconfigured.scan(PDF)).status).toBe('failed');
    expect(createMalwareScanner({ NODE_ENV: 'production', CLAMD_PORT: 3310, CLAMD_TIMEOUT_MS: 5000 })).toBeInstanceOf(
      UnconfiguredScanner,
    );
    expect(createMalwareScanner({ NODE_ENV: 'development', CLAMD_PORT: 3310, CLAMD_TIMEOUT_MS: 5000 })).toBeInstanceOf(
      LocalDevScanner,
    );
    expect(
      createMalwareScanner({ NODE_ENV: 'production', CLAMD_HOST: '127.0.0.1', CLAMD_PORT: 3310, CLAMD_TIMEOUT_MS: 5000 }),
    ).toBeInstanceOf(ClamdScanner);
  });

  it('streams chunks via zINSTREAM protocol and handles EICAR and daemon errors', async () => {
    const mockConnect = (mode: 'ok' | 'error'): (() => ClamdStream) => () => {
      const received: Buffer[] = [];
      const stream = new Duplex({
        write(chunk: Buffer, _encoding, callback) {
          received.push(chunk);
          const full = Buffer.concat(received);
          if (full.length >= 14 && full.subarray(full.length - 4).equals(Buffer.alloc(4, 0))) {
            expect(full.subarray(0, 10).toString('ascii')).toBe('zINSTREAM\0');
            const reply = full.includes(EICAR) ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0';
            stream.push(reply);
            stream.push(null);
          }
          callback();
        },
        read() {},
      }) as ClamdStream;
      stream.setTimeout = () => stream;
      queueMicrotask(() => {
        if (mode === 'error') stream.emit('error', new Error('ECONNREFUSED'));
        else stream.emit('connect');
      });
      return stream;
    };

    const scanner = new ClamdScanner({ host: '127.0.0.1', port: 3310 }, 2000, mockConnect('ok'));
    expect(await scanner.scan(PDF)).toEqual({ status: 'clean' });
    expect(await scanner.scan(Buffer.concat([PDF, EICAR]))).toEqual({
      status: 'infected',
      signature: 'Eicar-Test-Signature',
    });

    const down = new ClamdScanner({ host: '127.0.0.1', port: 3310 }, 500, mockConnect('error'));
    expect(await down.scan(PDF)).toEqual({ status: 'failed', reason: 'ECONNREFUSED' });
  });
});
