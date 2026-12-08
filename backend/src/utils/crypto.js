import crypto from 'crypto';
import { env } from '../config/env.js';

const getEncryptionKey = () =>
  crypto.createHash('sha256').update(env.tokenEncryptionKey).digest();

/**
 * Generates a cryptographically random, URL-safe sharing token (256 bits of entropy).
 */
export function generateShareToken() {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Generates a cryptographically random session identifier for a recipient session.
 */
export function generateSessionId() {
  return `sess_${crypto.randomBytes(12).toString('hex')}`;
}

/**
 * Hashes a raw sharing token with SHA-256 for storage and lookup.
 */
export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

/**
 * Encrypts a raw token using AES-256-GCM so authenticated admins can retrieve
 * active share URLs for copying/WhatsApp sharing without exposing plaintext tokens at rest.
 */
export function encryptToken(rawToken) {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(rawToken, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts an encrypted token stored for admin link management.
 */
export function decryptToken(payload) {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  try {
    const key = getEncryptionKey();
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
