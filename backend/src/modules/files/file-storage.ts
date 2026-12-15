import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

export const FILE_STORAGE_ROOT = Symbol('FILE_STORAGE_ROOT');

const STORAGE_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Private disk storage scoped by organisation (`<root>/<orgId>/<fileId>`).
 * Keys contain UUIDs only, never user-supplied filenames, and are never served statically.
 */
@Injectable()
export class LocalFileStorage {
  private readonly root: string;

  constructor(@Inject(FILE_STORAGE_ROOT) rootDir: string) {
    this.root = resolve(rootDir);
  }

  buildStorageKey(orgId: string, fileId: string): string {
    if (!UUID.test(orgId) || !UUID.test(fileId)) {
      throw new Error('Storage keys require valid organisation and file UUIDs.');
    }
    return `${orgId}/${fileId}`;
  }

  resolveKey(storageKey: string): string {
    if (!STORAGE_KEY.test(storageKey)) {
      throw new Error('Invalid storage key.');
    }
    const target = resolve(this.root, storageKey);
    if (!target.startsWith(`${this.root}${sep}`)) {
      throw new Error('Storage key escapes private storage root.');
    }
    return target;
  }

  async write(storageKey: string, bytes: Buffer): Promise<void> {
    const path = this.resolveKey(storageKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes, { flag: 'wx' });
  }

  async read(storageKey: string): Promise<Buffer> {
    const path = this.resolveKey(storageKey);
    try {
      return await readFile(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('File not found');
      }
      throw error;
    }
  }

  async remove(storageKey: string): Promise<void> {
    const path = this.resolveKey(storageKey);
    try {
      await unlink(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}
