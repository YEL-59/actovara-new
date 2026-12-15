import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  GoneException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { apiBaseUrl, Env } from '../../config/env';
import { DbContext, runInContext } from '../../database/db-context';
import { PrismaService } from '../../database/prisma.service';
import type { AuditEntity, Prisma, ScanStatus, StoredFile } from '../../generated/prisma/client';
import { AuditService, Performer } from '../audit/audit.service';
import { jobRequestInfo, RequestInfo } from '../audit/request-info';
import { LocalFileStorage } from './file-storage';
import { defaultDisposition, UploadProfile, validateUpload } from './file-type';
import { MALWARE_SCANNER, MalwareScanner } from './scanner';
import { FileDisposition, signFileToken, verifyFileToken } from './signed-url';

export const FILE_SIGNING_SECRET = Symbol('FILE_SIGNING_SECRET');

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

export interface UploadAuditContext {
  by?: Performer;
  externalActor?: { id: string; name: string; request: RequestInfo };
  entityType?: AuditEntity;
  entityId?: string;
}

export interface SignedFileUrl {
  url: string;
  expiresAt: string;
  fileName: string;
  mimeType: string;
}

export interface FileSummary {
  _id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: StoredFile['scanStatus'];
}

export const fileSummary = (file: Pick<StoredFile, 'id' | 'name' | 'mimeType' | 'sizeBytes' | 'scanStatus'>): FileSummary => ({
  _id: file.id,
  name: file.name,
  mimeType: file.mimeType,
  sizeBytes: file.sizeBytes,
  scanStatus: file.scanStatus,
});

const INFECTED_MESSAGE = 'This file failed the security scan and was blocked.';

/**
 * Private organisation-scoped file storage with content-based type detection, malware scanning,
 * checksum verification and short-lived HMAC download links (docs/08, section 6; tasks 4.1 & 4.2).
 */
@Injectable()
export class FilesService {
  private readonly logger = new Logger('Files');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: LocalFileStorage,
    private readonly config: ConfigService<Env, true>,
    private readonly audit: AuditService,
    @Inject(MALWARE_SCANNER) private readonly scanner: MalwareScanner,
    @Inject(FILE_SIGNING_SECRET) private readonly signingSecret: string,
  ) {}

  /**
   * Validates the upload from its bytes, scans it for malware, writes clean/pending bytes under
   * `<orgId>/<fileId>` in private storage, and inserts the `StoredFile` row inside `tx`.
   * Infected uploads are blocked with 400, never kept on disk, and recorded in the audit log.
   */
  async storeUpload(
    tx: Prisma.TransactionClient,
    tenant: TenantContext,
    upload: { buffer?: Buffer; originalName?: string },
    profile: UploadProfile,
    auditContext?: UploadAuditContext,
  ): Promise<StoredFile> {
    const validated = validateUpload(upload, profile);
    const scan = await this.scanner.scan(upload.buffer!);

    if (scan.status === 'infected') {
      this.logger.warn({ orgId: tenant.orgId, fileName: validated.name, signature: scan.signature }, 'Blocked infected upload');
      await this.recordBlockedUpload(tenant, validated.name, scan.signature, auditContext);
      throw new BadRequestException({
        message: INFECTED_MESSAGE,
        errorSources: [{ path: 'file', message: INFECTED_MESSAGE }],
      });
    }

    let scanStatus: ScanStatus = 'clean';
    if (scan.status === 'failed') {
      scanStatus = 'pending';
      this.logger.warn({ orgId: tenant.orgId, fileName: validated.name, reason: scan.reason }, 'Malware scan unavailable; upload held as pending');
    }

    const id = randomUUID();
    const storageKey = this.storage.buildStorageKey(tenant.orgId, id);
    await this.storage.write(storageKey, upload.buffer!);
    try {
      return await tx.storedFile.create({
        data: {
          id,
          orgId: tenant.orgId,
          storageKey,
          name: validated.name,
          mimeType: validated.mimeType,
          sizeBytes: validated.sizeBytes,
          checksum: validated.checksum,
          scanStatus,
        },
      });
    } catch (error) {
      await this.storage.remove(storageKey);
      throw error;
    }
  }

  /**
   * Background/retry scan for a `pending` stored file (docs/14, section 7).
   * Skips files that have already been scanned; removes bytes and audits if infected.
   */
  async scanPendingFile(tenant: TenantContext, fileId: string): Promise<'clean' | 'infected' | 'failed' | 'skipped'> {
    const record = await runInContext(this.prisma, tenant, (tx) => tx.storedFile.findUnique({ where: { id: fileId } }));
    if (!record || record.scanStatus !== 'pending') return 'skipped';

    const bytes = await this.storage.read(record.storageKey);
    const actualChecksum = createHash('sha256').update(bytes).digest('hex');
    if (actualChecksum !== record.checksum) {
      await runInContext(this.prisma, tenant, (tx) =>
        tx.storedFile.updateMany({ where: { id: record.id, scanStatus: 'pending' }, data: { scanStatus: 'failed' } }),
      );
      return 'failed';
    }

    const result = await this.scanner.scan(bytes);
    const updated = await runInContext(this.prisma, tenant, async (tx) => {
      const { count } = await tx.storedFile.updateMany({
        where: { id: record.id, scanStatus: 'pending' },
        data: { scanStatus: result.status },
      });
      if (count === 1 && result.status === 'infected') {
        await this.audit.record(tx, {
          orgId: tenant.orgId,
          actor: { name: 'Malware scanner', role: 'system' },
          action: 'delete',
          entityType: 'organisation',
          entityId: tenant.orgId,
          summary: `Quarantined infected file ${record.name} (${result.signature})`,
          after: { fileId: record.id, fileName: record.name, signature: result.signature, scanStatus: 'infected' },
          request: jobRequestInfo(randomUUID()),
        });
      }
      return count === 1;
    });

    if (!updated) return 'skipped';
    if (result.status === 'infected') await this.storage.remove(record.storageKey);
    return result.status;
  }

  removeStored(storageKey: string): Promise<void> {
    return this.storage.remove(storageKey);
  }

  /** Issues a short-lived (default 5 min, max 15 min) signed URL for a file that has scanned clean. */
  signDownload(
    orgId: string,
    file: Pick<StoredFile, 'id' | 'name' | 'mimeType' | 'scanStatus'>,
    options?: { ttlSeconds?: number; disposition?: FileDisposition },
  ): SignedFileUrl {
    this.assertClean(file);
    const disposition = options?.disposition ?? defaultDisposition(file.mimeType);
    const { token, expiresAt } = signFileToken(
      { orgId, fileId: file.id, disposition, ttlSeconds: options?.ttlSeconds },
      this.signingSecret,
    );
    const base = apiBaseUrl({
      API_URL: this.config.get('API_URL', { infer: true }),
      HOST: this.config.get('HOST', { infer: true }),
      PORT: this.config.get('PORT', { infer: true }),
    });
    return { url: `${base}/files/${token}`, expiresAt: expiresAt.toISOString(), fileName: file.name, mimeType: file.mimeType };
  }

  /** Direct download inside an already-authorised tenant transaction/context. */
  async downloadByPermission(tenant: TenantContext, fileId: string): Promise<{ file: StoredFile; bytes: Buffer }> {
    const file = await runInContext(this.prisma, tenant, (tx) => tx.storedFile.findUnique({ where: { id: fileId } }));
    if (!file) throw new NotFoundException('File not found');
    return { file, bytes: await this.readVerified(file) };
  }

  /** Verifies HMAC signature and expiry first, then loads the file within that organisation's RLS context. */
  async downloadBySignedToken(signedToken: string): Promise<{ file: StoredFile; bytes: Buffer; disposition: FileDisposition }> {
    const claims = verifyFileToken(signedToken, this.signingSecret);
    const file = await runInContext(this.prisma, { scope: 'tenant', orgId: claims.orgId }, async (tx) => {
      const org = await tx.organisation.findUnique({ where: { id: claims.orgId }, select: { status: true } });
      if (!org) throw new NotFoundException('File not found');
      if (org.status === 'suspended') throw new GoneException('This download link is no longer available.');
      const record = await tx.storedFile.findUnique({ where: { id: claims.fileId } });
      if (!record) throw new NotFoundException('File not found');
      return record;
    });
    return { file, bytes: await this.readVerified(file), disposition: claims.disposition };
  }

  private async recordBlockedUpload(
    tenant: TenantContext,
    fileName: string,
    signature: string,
    auditContext?: UploadAuditContext,
  ): Promise<void> {
    const entityType = auditContext?.entityType ?? 'organisation';
    const entityId = auditContext?.entityId ?? tenant.orgId;
    const summary = `Blocked infected upload (${fileName}: ${signature})`;
    const after = { fileName, signature, scanStatus: 'infected' };

    await runInContext(this.prisma, tenant, async (auditTx) => {
      if (auditContext?.by) {
        await this.audit.recordBy(auditTx, auditContext.by, { action: 'delete', entityType, entityId, summary, after });
        return;
      }
      if (auditContext?.externalActor) {
        await this.audit.record(auditTx, {
          orgId: tenant.orgId,
          actor: { id: auditContext.externalActor.id, name: auditContext.externalActor.name, role: 'external' },
          action: 'delete',
          entityType,
          entityId,
          summary,
          after,
          request: auditContext.externalActor.request,
        });
        return;
      }
      await this.audit.record(auditTx, {
        orgId: tenant.orgId,
        actor: { name: 'Malware scanner', role: 'system' },
        action: 'delete',
        entityType,
        entityId,
        summary,
        after,
        request: jobRequestInfo(randomUUID()),
      });
    });
  }

  private assertClean(file: Pick<StoredFile, 'scanStatus'>): void {
    if (file.scanStatus !== 'clean') {
      throw new ConflictException('This file cannot be downloaded until its security scan passes.');
    }
  }

  private async readVerified(file: StoredFile): Promise<Buffer> {
    this.assertClean(file);
    const bytes = await this.storage.read(file.storageKey);
    const actualChecksum = createHash('sha256').update(bytes).digest('hex');
    if (actualChecksum !== file.checksum) {
      throw new InternalServerErrorException('Stored file integrity check failed.');
    }
    return bytes;
  }
}
