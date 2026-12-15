import { FileInterceptor } from '@nestjs/platform-express';
import { PROFILE_RULES, UploadProfile } from './file-type';

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** Memory-buffered multipart parser bounded by the profile's maximum size (20 MB documents, 5 MB photos). */
export function uploadInterceptor(profile: UploadProfile) {
  return FileInterceptor('file', {
    limits: { fileSize: PROFILE_RULES[profile].maxBytes, files: 1 },
  });
}
