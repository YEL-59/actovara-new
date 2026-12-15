import type { Certificate, StoredFile } from '../../generated/prisma/client';
import { FileSummary, fileSummary } from '../files/files.service';

export type CertificateWithFile = Certificate & { file: StoredFile | null };

export interface CertificateRecord {
  _id: string;
  propertyId: string;
  requirementId: string;
  complianceTypeId: string;
  version: number;
  isCurrent: boolean;
  issueDate: string;
  reviewDate?: string;
  expiryDate?: string;
  expiryCalculated: boolean;
  /** Absent for imported certificates until a file is uploaded as a new version. */
  file?: FileSummary;
  notes?: string;
  uploadedBy: { _id: string; name: string };
  createdAt: string;
}

export const day = (value: Date) => value.toISOString().slice(0, 10);

export function certificateRecord(row: CertificateWithFile): CertificateRecord {
  return {
    _id: row.id,
    propertyId: row.propertyId,
    requirementId: row.requirementId,
    complianceTypeId: row.complianceTypeId,
    version: row.version,
    isCurrent: row.isCurrent,
    issueDate: day(row.issueDate),
    ...(row.reviewDate ? { reviewDate: day(row.reviewDate) } : {}),
    ...(row.expiryDate ? { expiryDate: day(row.expiryDate) } : {}),
    expiryCalculated: row.expiryCalculated,
    ...(row.file ? { file: fileSummary(row.file) } : {}),
    ...(row.notes ? { notes: row.notes } : {}),
    uploadedBy: { _id: row.uploadedById, name: row.uploadedByName },
    createdAt: row.createdAt.toISOString(),
  };
}
