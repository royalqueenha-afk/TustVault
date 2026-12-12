import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const VAULT_DIR = path.resolve(process.cwd(), 'storage', 'vault');

export type AllowedExtension = 'pdf' | 'docx' | 'jpg' | 'png';

const EXTENSION_MIME_MAP: Record<AllowedExtension, string[]> = {
  pdf: ['application/pdf'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/octet-stream', // some browsers send generic octet-stream for docx; magic bytes enforce OOXML
  ],
  jpg: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  png: ['image/png'],
};

const CANONICAL_MIME_MAP: Record<AllowedExtension, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg',
  png: 'image/png',
};

const STORAGE_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|docx|jpg|png)$/i;

export function ensureVaultDirectory(): void {
  if (!fs.existsSync(VAULT_DIR)) {
    fs.mkdirSync(VAULT_DIR, { recursive: true });
  }
}

export function sanitizeDisplayFilename(rawName: string): string {
  const base = path.basename(rawName || 'document');
  // Strip control characters, path separators, quotes, and newlines
  const cleaned = base
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\/\\:*?"<>|]/g, '_')
    .trim();
  return (cleaned || 'document').slice(0, 255);
}

export function normalizeExtension(filename: string): AllowedExtension | null {
  const ext = path.extname(filename).toLowerCase().replace('.', '');
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'jpg' || ext === 'jpeg') return 'jpg';
  if (ext === 'png') return 'png';
  return null;
}

function hasPdfSignature(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

function hasPngSignature(buffer: Buffer): boolean {
  if (buffer.length < 8) return false;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return sig.every((byte, idx) => buffer[idx] === byte);
}

function hasJpegSignature(buffer: Buffer): boolean {
  if (buffer.length < 3) return false;
  return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

function hasDocxSignature(buffer: Buffer): boolean {
  if (buffer.length < 30) return false;
  // Must be a ZIP archive starting with PK\x03\x04
  const isZip =
    buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  if (!isZip) return false;
  // Confirm OOXML structure markers are present in the archive bytes
  const contentLatin1 = buffer.toString('latin1');
  return (
    contentLatin1.includes('[Content_Types].xml') && contentLatin1.includes('word/')
  );
}

export interface FileValidationResult {
  valid: true;
  extension: AllowedExtension;
  canonicalMimeType: string;
  sanitizedFilename: string;
  sha256Checksum: string;
}

export interface FileValidationError {
  valid: false;
  error: string;
}

export function validateUploadedFile(
  originalName: string,
  declaredMimeType: string,
  buffer: Buffer,
): FileValidationResult | FileValidationError {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File exceeds the maximum allowed size of ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB.`,
    };
  }

  const sanitizedFilename = sanitizeDisplayFilename(originalName);
  const extension = normalizeExtension(sanitizedFilename);
  if (!extension) {
    return {
      valid: false,
      error: 'Unsupported file type. Only PDF, DOCX, JPG, and PNG files are allowed.',
    };
  }

  const normalizedMime = (declaredMimeType || '').toLowerCase().split(';')[0].trim();
  const allowedMimes = EXTENSION_MIME_MAP[extension];
  if (!allowedMimes.includes(normalizedMime)) {
    return {
      valid: false,
      error: 'File MIME type does not match the allowed type for this extension.',
    };
  }

  // Verify actual file content via magic bytes
  let signatureMatches = false;
  switch (extension) {
    case 'pdf':
      signatureMatches = hasPdfSignature(buffer);
      break;
    case 'png':
      signatureMatches = hasPngSignature(buffer);
      break;
    case 'jpg':
      signatureMatches = hasJpegSignature(buffer);
      break;
    case 'docx':
      signatureMatches = hasDocxSignature(buffer);
      break;
  }

  if (!signatureMatches) {
    return {
      valid: false,
      error: `File content does not match a valid ${extension.toUpperCase()} document.`,
    };
  }

  const sha256Checksum = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    valid: true,
    extension,
    canonicalMimeType: CANONICAL_MIME_MAP[extension],
    sanitizedFilename,
    sha256Checksum,
  };
}

export function resolveSafeVaultPath(storageKey: string): string | null {
  if (!STORAGE_KEY_PATTERN.test(storageKey)) {
    return null;
  }
  const resolvedPath = path.resolve(VAULT_DIR, storageKey);
  if (!resolvedPath.startsWith(VAULT_DIR + path.sep)) {
    return null;
  }
  return resolvedPath;
}

export function savePrivateFile(buffer: Buffer, extension: AllowedExtension): string {
  ensureVaultDirectory();
  const storageKey = `${crypto.randomUUID()}.${extension}`;
  const targetPath = resolveSafeVaultPath(storageKey);
  if (!targetPath) {
    throw new Error('Failed to generate a safe private storage path.');
  }
  fs.writeFileSync(targetPath, buffer, { mode: 0o600 });
  return storageKey;
}

export function deletePrivateFile(storageKey: string): void {
  const targetPath = resolveSafeVaultPath(storageKey);
  if (!targetPath) return;
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }
}
