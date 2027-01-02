import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { config } from './config/index.js';
import { testConnection } from './database/db.js';
import { errorHandler } from './middleware/errorHandler.js';
import { ensureAllDomainAuditColumns, sanitizeAuditPayloadMiddleware } from './utils/auditTrail.js';

import authRoutes from './modules/auth/authRoutes.js';
import platformAdminRoutes from './modules/platformAdmin/platformAdminRoutes.js';
import shopsRoutes from './modules/shops/shopsRoutes.js';
import usersRoutes from './modules/users/usersRoutes.js';
import inventoryRoutes from './modules/inventory/inventoryRoutes.js';
import transactionsRoutes from './modules/transactions/transactionsRoutes.js';
import placeholdersRoutes from './modules/placeholders/placeholdersRoutes.js';
import fmsRoutes from './modules/fms/fmsRoutes.js';
import { getPublicShopBySlug, createPublicShopReview } from './modules/shops/shopsController.js';
import {
  registerStorefrontCustomer,
  loginStorefrontCustomer,
  getStorefrontCustomerMe,
  syncStorefrontCustomerCart,
  checkoutStorefrontCustomerCart,
  createPublicStorefrontInquiry,
  createStorefrontRazorpayOrder,
  verifyStorefrontRazorpayPayment,
  moveClientApprovalToBag,
  approveClientMemoToOrder,
  requestClientMemoReturn,
  reorderClientOrderToCart,
  requestClientDesignVariation,
} from './modules/storefront/storefrontCustomerController.js';
import paymentsRoutes from './modules/payments/paymentsRoutes.js';
import familyRoutes from './modules/family/familyRoutes.js';
import superAdminRoutes from './modules/superAdmin/superAdminRoutes.js';
import helpTicketsRoutes from './modules/helpTickets/helpTicketsRoutes.js';
import chatsRoutes from './modules/chats/chatsRoutes.js';
import productionRoutes from './modules/production/productionRoutes.js';
import npdRoutes from './modules/manufacturing/npdRoutes.js';
import { ensureNpdSchema } from './modules/manufacturing/npdSchema.js';
import { ensureWorkshopSchema } from './modules/production/workshopSchema.js';
import ordersRoutes from './modules/orders/ordersRoutes.js';
import filesRoutes from './modules/files/filesRoutes.js';
import accountingRoutes from './modules/accounting/accountingRoutes.js';
import mastersRoutes from './modules/masters/mastersRoutes.js';
import accountsRoutes from './modules/accounts/accountsRoutes.js';
import dataMigrationRoutes from './modules/dataMigration/dataMigrationRoutes.js';
import clientsRoutes from './modules/clients/clientsRoutes.js';
import dashboardRoutes from './modules/dashboard/dashboardRoutes.js';
import hrBiometricRoutes from './modules/hr/hrBiometricRoutes.js';
import outsourceRoutes from './modules/outsource/outsourceRoutes.js';
import { ensureOutsourceSchema } from './modules/outsource/outsourceSchema.js';
import vendorRoutes from './modules/vendor/vendorRoutes.js';
import { ensureVendorSchema } from './modules/vendor/vendorSchema.js';
import { ensureCanonicalAccountsSchema } from './modules/accounts/accountsSchema.js';
import { getPublicSharedCatalogue } from './modules/inventory/designCatalogueController.js';
import { backfillAllShopsJewellerySkus } from './modules/inventory/skuBomController.js';
import { getMediaRootDir } from './modules/files/storageDriver.js';
import { getModulePricing } from './modules/platformAdmin/platformAdminController.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Ensure uploads / media volume folder exists
const uploadPath = getMediaRootDir();
if (!fs.existsSync(uploadPath)) {
  fs.mkdirSync(uploadPath, { recursive: true });
}

// Middlewares
app.use(cors({
  origin: '*',
  credentials: true,
}));

app.use(express.json({
  limit: '15mb',
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  },
}));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(sanitizeAuditPayloadMiddleware);

// Static uploads serving
app.use('/uploads', express.static(uploadPath));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'online',
    app: 'NRXTOO Multi-Tenant Jewellery & Stones Suite API',
    runtime: 'Node.js (Pure JavaScript)',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Module Routes
app.use('/api/auth', authRoutes);
app.use('/api/platform-admin', platformAdminRoutes);
app.use('/api/shops', shopsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/transactions', transactionsRoutes);
app.use('/api/placeholders', placeholdersRoutes);
app.use('/api/fms', fmsRoutes);
app.get('/api/public/shop/:slug', getPublicShopBySlug);
app.post('/api/public/shop/:slug/reviews', createPublicShopReview);
app.post('/api/public/shop/:slug/customers/register', registerStorefrontCustomer);
app.post('/api/public/shop/:slug/customers/login', loginStorefrontCustomer);
app.get('/api/public/shop/:slug/customers/me', getStorefrontCustomerMe);
app.put('/api/public/shop/:slug/customers/cart', syncStorefrontCustomerCart);
app.post('/api/public/shop/:slug/customers/checkout', checkoutStorefrontCustomerCart);
app.post('/api/public/shop/:slug/customers/create-razorpay-order', createStorefrontRazorpayOrder);
app.post('/api/public/shop/:slug/customers/verify-razorpay-payment', verifyStorefrontRazorpayPayment);
app.post('/api/public/shop/:slug/customers/approvals/:memoId/move-to-bag', moveClientApprovalToBag);
app.post('/api/public/shop/:slug/customers/approvals/:memoId/approve-order', approveClientMemoToOrder);
app.post('/api/public/shop/:slug/customers/approvals/:memoId/request-return', requestClientMemoReturn);
app.post('/api/public/shop/:slug/customers/orders/reorder', reorderClientOrderToCart);
app.post('/api/public/shop/:slug/customers/design-variations', requestClientDesignVariation);
app.post('/api/public/shop/:slug/inquiries', createPublicStorefrontInquiry);
app.get('/api/catalogues/shared/:token', getPublicSharedCatalogue);
app.get('/api/public/catalogue/:token', getPublicSharedCatalogue);
app.get('/api/public/shop/:slug/catalogue/:token', getPublicSharedCatalogue);
app.use('/api/payments', paymentsRoutes);
app.use('/api/family', familyRoutes);
app.use('/api/super-admin', superAdminRoutes);
app.use('/api/help-tickets', helpTicketsRoutes);
app.use('/api/chats', chatsRoutes);
app.use('/api/production', productionRoutes);
app.use('/api/manufacturing/npd', npdRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/files', filesRoutes);
app.use('/api/accounting', accountingRoutes);
app.use('/api/masters', mastersRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/clients', clientsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/data-migration', dataMigrationRoutes);
app.use('/api/hr', hrBiometricRoutes);
app.use('/api/outsource', outsourceRoutes);
app.use('/api/vendor', vendorRoutes);
app.get('/api/module-pricing', getModulePricing);
app.get('/api/public/platform-legal', (_req, res) => {
  res.json({
    success: true,
    legal: config.legal,
  });
});

// Global Error Handler
app.use(errorHandler);

// Start server
const PORT = config.port;
app.listen(PORT, async () => {
  console.log(`====================================================`);
  console.log(`✨ NRXTOO Jewellery & Stones Backend API (JavaScript) ✨`);
  console.log(`   Local Server: http://localhost:${PORT}`);
  console.log(`   Health Check: http://localhost:${PORT}/api/health`);
  console.log(`====================================================`);

  await testConnection();
  ensureCanonicalAccountsSchema()
    .then(() => ensureAllDomainAuditColumns())
    .then(() => ensureNpdSchema())
    .then(() => ensureWorkshopSchema())
    .then(() => ensureOutsourceSchema())
    .then(() => ensureVendorSchema())
    .catch((err) => console.warn('[Canonical Schema Init Warning]:', err.message));
  backfillAllShopsJewellerySkus().catch((err) =>
    console.warn('[SKU Backfill Warning]:', err.message)
  );
});

export default app;
