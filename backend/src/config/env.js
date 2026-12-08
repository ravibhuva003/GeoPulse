import dotenv from 'dotenv';

dotenv.config();

const parseRetentionHours = (val) => {
  const parsed = Number(val);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 72;
};

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/liveshare',
  useInMemoryDb: process.env.USE_IN_MEMORY_DB === 'true',
  jwtSecret: process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-only-jwt-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  tokenEncryptionKey:
    process.env.TOKEN_ENCRYPTION_KEY || (process.env.NODE_ENV === 'production' ? '' : 'dev-only-encryption-key-change-me'),
  clientUrls: (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean),
  publicShareBaseUrl: (process.env.PUBLIC_SHARE_BASE_URL || process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, ''),
  locationRetentionHours: parseRetentionHours(process.env.LOCATION_RETENTION_HOURS),
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
};

export function validateProductionEnv() {
  if (env.nodeEnv === 'production') {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
    }
    if (!process.env.TOKEN_ENCRYPTION_KEY || process.env.TOKEN_ENCRYPTION_KEY.length < 16) {
      throw new Error('TOKEN_ENCRYPTION_KEY must be set in production.');
    }
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI must be set in production.');
    }
  }
}
