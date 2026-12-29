import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'nrxtoo-super-secret-jwt-key-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'nrxtoo_jewellery_db',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    max: parseInt(process.env.DB_POOL_MAX || '20', 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  },
  uploadDir: process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads'),
  legal: {
    brandName: 'NRXTOO',
    suiteName: 'NRXTOO Jewellery & Stones Suite',
    effectiveDate: process.env.LEGAL_EFFECTIVE_DATE || 'December 29, 2026',
    legalEntityName: process.env.LEGAL_ENTITY_NAME || 'NRXTOO Jewellery & Stones Suite',
    supportEmail: process.env.LEGAL_SUPPORT_EMAIL || process.env.SUPPORT_EMAIL || 'info@nrxtoo.com',
    legalEmail: process.env.LEGAL_CONTACT_EMAIL || process.env.LEGAL_SUPPORT_EMAIL || 'info@nrxtoo.com',
    supportPhone: process.env.SUPPORT_PHONE || '7879197603',
    registeredAddress: process.env.LEGAL_REGISTERED_ADDRESS || 'Jaipur, Rajasthan, India',
    governingLawJurisdiction: process.env.LEGAL_GOVERNING_LAW || 'India (Courts at Jaipur, Rajasthan)',
    retentionDeleteWindowDays: Math.max(1, parseInt(process.env.LEGAL_DELETION_WINDOW_DAYS || '30', 10) || 30),
  },
};
