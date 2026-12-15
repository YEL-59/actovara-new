import { createConnection, type NetConnectOpts } from 'node:net';
import type { Duplex } from 'node:stream';
import type { Env } from '../../config/env';

export const MALWARE_SCANNER = Symbol('MALWARE_SCANNER');

/** Standard EICAR anti-malware test signature (never executed; recognised by ClamAV and local dev scanner). */
export const EICAR_SIGNATURE = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const EICAR_BYTES = Buffer.from(EICAR_SIGNATURE, 'ascii');
const CHUNK_SIZE = 64 * 1024;

export type ScanResult =
  | { status: 'clean' }
  | { status: 'infected'; signature: string }
  | { status: 'failed'; reason: string };

export interface MalwareScanner {
  scan(bytes: Buffer): Promise<ScanResult>;
}

/** Parses a single `zINSTREAM` response line from ClamAV (`stream: OK` or `stream: <name> FOUND`). */
export function parseClamdResponse(raw: string): ScanResult {
  const line = raw.replace(/\0+$/g, '').trim();
  if (/^stream:\s*OK$/i.test(line)) return { status: 'clean' };
  const found = /^stream:\s*(.+?)\s+FOUND$/i.exec(line);
  if (found) return { status: 'infected', signature: found[1] };
  return { status: 'failed', reason: line || 'Empty response from ClamAV daemon.' };
}

export interface ClamdStream extends Duplex {
  setTimeout(timeout: number): this;
}

/** Streams bytes to `clamd` using the `zINSTREAM` protocol over TCP or Unix domain socket. */
export class ClamdScanner implements MalwareScanner {
  constructor(
    private readonly target: NetConnectOpts,
    private readonly timeoutMs = 15_000,
    private readonly connect: (target: NetConnectOpts) => ClamdStream = createConnection,
  ) {}

  scan(bytes: Buffer): Promise<ScanResult> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (result: ScanResult) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(result);
      };

      const socket = this.connect(this.target);
      const chunks: Buffer[] = [];
      socket.setTimeout(this.timeoutMs);

      socket.on('connect', () => {
        socket.write(Buffer.from('zINSTREAM\0', 'ascii'));
        for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
          const slice = bytes.subarray(offset, offset + CHUNK_SIZE);
          const header = Buffer.allocUnsafe(4);
          header.writeUInt32BE(slice.length, 0);
          socket.write(header);
          socket.write(slice);
        }
        socket.write(Buffer.alloc(4, 0));
      });

      socket.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        if (chunk.includes(0)) {
          done(parseClamdResponse(Buffer.concat(chunks).toString('utf8')));
        }
      });

      socket.on('end', () => {
        if (chunks.length) done(parseClamdResponse(Buffer.concat(chunks).toString('utf8')));
        else done({ status: 'failed', reason: 'ClamAV closed the connection without a verdict.' });
      });

      socket.on('timeout', () => done({ status: 'failed', reason: 'ClamAV scan timed out.' }));
      socket.on('error', (err) => done({ status: 'failed', reason: err.message }));
    });
  }
}

/**
 * Local development and test scanner when ClamAV is not installed on the workstation.
 * Blocks the EICAR test signature; never used in staging or production.
 */
export class LocalDevScanner implements MalwareScanner {
  async scan(bytes: Buffer): Promise<ScanResult> {
    if (bytes.includes(EICAR_BYTES)) {
      return { status: 'infected', signature: 'Eicar-Signature' };
    }
    return { status: 'clean' };
  }
}

/** Fails closed in staging/production when ClamAV is not configured, keeping downloads blocked. */
export class UnconfiguredScanner implements MalwareScanner {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async scan(_bytes: Buffer): Promise<ScanResult> {
    return { status: 'failed', reason: 'No malware scanner is configured.' };
  }
}

export function createMalwareScanner(
  env: Pick<Env, 'NODE_ENV' | 'CLAMD_HOST' | 'CLAMD_PORT' | 'CLAMD_SOCKET' | 'CLAMD_TIMEOUT_MS'>,
): MalwareScanner {
  if (env.CLAMD_SOCKET) return new ClamdScanner({ path: env.CLAMD_SOCKET }, env.CLAMD_TIMEOUT_MS);
  if (env.CLAMD_HOST) return new ClamdScanner({ host: env.CLAMD_HOST, port: env.CLAMD_PORT }, env.CLAMD_TIMEOUT_MS);
  return env.NODE_ENV === 'production' || env.NODE_ENV === 'staging'
    ? new UnconfiguredScanner()
    : new LocalDevScanner();
}
