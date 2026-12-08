import crypto from 'crypto';

// Derive a 32-byte key from process.env.ROOM_CODE_SECRET, or ephemeral random fallback in dev
const fallbackSecret = crypto.randomBytes(32);

function getAesKey(): Buffer {
  const raw = process.env.ROOM_CODE_SECRET?.trim();
  if (!raw) return fallbackSecret;
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptRoomCode(plain: string): string {
  const trimmed = plain.trim().slice(0, 64);
  if (!trimmed) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${encrypted.toString('hex')}`;
}

export function decryptRoomCode(encoded: string | null | undefined): string | null {
  if (!encoded) return null;
  const parts = encoded.split('.');
  if (parts.length !== 3) return null;
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getAesKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}
