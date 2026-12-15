import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

export type UploadProfile = 'document' | 'photo';
export type SupportedMimeType = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/heic' | 'image/webp';

const MB = 1024 * 1024;
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs']);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const PROFILE_RULES: Record<
  UploadProfile,
  { maxBytes: number; allowedMimeTypes: readonly SupportedMimeType[]; tooLargeMessage: string; wrongTypeMessage: string }
> = {
  document: {
    maxBytes: 20 * MB,
    allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/heic'],
    tooLargeMessage: 'Files must be 20 MB or smaller.',
    wrongTypeMessage: 'Upload a PDF, JPG, PNG or HEIC file.',
  },
  photo: {
    maxBytes: 5 * MB,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
    tooLargeMessage: 'Photos must be 5 MB or smaller.',
    wrongTypeMessage: 'Upload a PNG, JPG or WebP image.',
  },
};

const EXTENSIONS: Record<SupportedMimeType, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/heic': '.heic',
  'image/webp': '.webp',
};

function isHeicFtyp(buffer: Buffer): boolean {
  if (buffer.length < 16) return false;
  if (buffer.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
  const boxSize = buffer.readUInt32BE(0);
  if (boxSize < 16 || boxSize > Math.max(buffer.length, 64)) return false;

  const major = buffer.subarray(8, 12).toString('ascii');
  if (HEIC_BRANDS.has(major)) return true;

  if (major !== 'mif1' && major !== 'msf1') return false;
  const limit = Math.min(boxSize, buffer.length);
  for (let offset = 16; offset + 4 <= limit; offset += 4) {
    if (HEIC_BRANDS.has(buffer.subarray(offset, offset + 4).toString('ascii'))) return true;
  }
  return false;
}

/** Detects file type solely from magic bytes in content, never from filename or Content-Type header. */
export function detectMimeType(buffer: Buffer): SupportedMimeType | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_MAGIC)) return 'image/png';
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (isHeicFtyp(buffer)) return 'image/heic';
  return null;
}

/** Strips directory parts and control/header-unsafe characters; never used as a storage path. */
export function sanitizeFileName(rawName: string | undefined, mimeType: SupportedMimeType): string {
  const leaf = basename((rawName ?? '').replace(/\\/g, '/'));
  // Strip C0/DEL control characters, quotes, and path separators.
  let cleaned = '';
  for (const ch of leaf) {
    const code = ch.charCodeAt(0);
    if (code < 32 || code === 127 || ch === '"' || ch === '/' || ch === '\\') continue;
    cleaned += ch;
  }
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  if (!cleaned) return `file${EXTENSIONS[mimeType]}`;
  return cleaned.length > 180 ? cleaned.slice(0, 180).trim() : cleaned;
}

export interface ValidatedUpload {
  name: string;
  mimeType: SupportedMimeType;
  sizeBytes: number;
  checksum: string;
}

export function validateUpload(input: { buffer?: Buffer; originalName?: string }, profile: UploadProfile): ValidatedUpload {
  const rules = PROFILE_RULES[profile];
  const buffer = input.buffer;
  if (!buffer || buffer.length === 0) {
    const message = 'Choose a file to upload.';
    throw new BadRequestException({ message, errorSources: [{ path: 'file', message }] });
  }
  if (buffer.length > rules.maxBytes) {
    throw new PayloadTooLargeException(rules.tooLargeMessage);
  }
  const mimeType = detectMimeType(buffer);
  if (!mimeType || !rules.allowedMimeTypes.includes(mimeType)) {
    throw new BadRequestException({
      message: rules.wrongTypeMessage,
      errorSources: [{ path: 'file', message: rules.wrongTypeMessage }],
    });
  }
  return {
    name: sanitizeFileName(input.originalName, mimeType),
    mimeType,
    sizeBytes: buffer.length,
    checksum: createHash('sha256').update(buffer).digest('hex'),
  };
}

export function defaultDisposition(mimeType: string): 'inline' | 'attachment' {
  return mimeType === 'image/heic' ? 'attachment' : 'inline';
}

export function contentDispositionHeader(disposition: 'inline' | 'attachment', fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\;]/g, '_') || 'download';
  const encoded = encodeURIComponent(fileName).replace(/['()*!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
