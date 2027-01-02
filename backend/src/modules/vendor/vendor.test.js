import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VENDOR_CATEGORIES,
  formatSpecificationSummary,
  normalizeCategoriesList,
  normalizeCategory,
  normalizeContactIdentifier,
  normalizeGstNumber,
  normalizeSpecifications,
} from './vendorConstants.js';
import { DEFAULT_SHOP_MODULES } from '../../config/modulesCatalog.js';
import {
  MODULE_NAME_TO_KEY,
  buildEmptyMatrix,
  buildFullAccessMatrix,
  checkModuleAnyRead,
  checkTabPermission,
} from '../../config/modulePermissionsConfig.js';
import { ALLOWED_MODULES } from '../files/storageDriver.js';

test('Vendor Constants: category normalization and deduplication', () => {
  assert.deepEqual(VENDOR_CATEGORIES, [
    'Loose Diamonds',
    'Color Stones',
    'Findings/Components',
    'Findings/Locks',
    'Packaging',
    'Tools/Consumables',
    'Others',
  ]);
  assert.equal(normalizeCategory('loose diamonds'), 'Loose Diamonds');
  assert.equal(normalizeCategory(' findings/locks '), 'Findings/Locks');
  assert.deepEqual(
    normalizeCategoriesList(['loose diamonds', 'Packaging', 'LOOSE DIAMONDS', 'Color Stones']),
    ['Loose Diamonds', 'Packaging', 'Color Stones']
  );
  assert.deepEqual(
    normalizeCategoriesList('Findings/Components, Tools/Consumables, packaging'),
    ['Findings/Components', 'Tools/Consumables', 'Packaging']
  );
});

test('Vendor Constants: contact identifier, GST, and specifications normalization', () => {
  const emailRes = normalizeContactIdentifier('  Sales.Diam@Example.COM ');
  assert.equal(emailRes.identifier, 'sales.diam@example.com');
  assert.equal(emailRes.isEmail, true);
  assert.equal(emailRes.email, 'sales.diam@example.com');
  assert.equal(emailRes.mobile, null);

  const mobileRes = normalizeContactIdentifier('+91 98201-54321');
  assert.equal(mobileRes.identifier, '919820154321');
  assert.equal(mobileRes.isEmail, false);
  assert.equal(mobileRes.mobile, '919820154321');
  assert.equal(mobileRes.email, null);

  assert.equal(normalizeGstNumber(' 24abcde1234f1z5 '), '24ABCDE1234F1Z5');
  assert.equal(normalizeGstNumber('   '), null);

  const specs = normalizeSpecifications({
    size: ' 1.8mm ',
    shape: 'Round',
    quality: 'VVS1-EF',
    color: 'D-E',
    notes: 'Calibrated parcel',
  });
  assert.deepEqual(specs, {
    size: '1.8mm',
    shape: 'Round',
    quality: 'VVS1-EF',
    color: 'D-E',
    notes: 'Calibrated parcel',
  });
  assert.equal(
    formatSpecificationSummary(specs),
    'Size: 1.8mm • Shape: Round • Quality: VVS1-EF • Color: D-E • Calibrated parcel'
  );
});

test('Vendor Module Wiring: catalog, permissions registry, and cloud storage driver', () => {
  assert.ok(
    DEFAULT_SHOP_MODULES.some((m) => m.key === 'vendor' && m.defaultEnabled === true),
    'vendor module should be registered in DEFAULT_SHOP_MODULES'
  );
  assert.equal(MODULE_NAME_TO_KEY['Vendor'], 'vendor');
  assert.ok(ALLOWED_MODULES.includes('vendor'), 'vendor should be in ALLOWED_MODULES for storageDriver');

  const empty = buildEmptyMatrix();
  assert.ok(empty.vendor?.tabs?.post_requirement);
  assert.ok(empty.vendor?.tabs?.requirements);
  assert.ok(empty.vendor?.tabs?.vendors);

  const full = buildFullAccessMatrix();
  assert.equal(full.vendor.tabs.post_requirement.create, true);
  assert.equal(full.vendor.tabs.requirements.read, true);
  assert.equal(full.vendor.tabs.vendors.update, true);

  const staffUser = {
    role: 'STAFF',
    tab_permissions: {
      vendor: {
        tabs: {
          post_requirement: { read: false, create: false, update: false, delete: false },
          requirements: { read: true, create: false, update: false, delete: false },
          vendors: { read: false, create: false, update: false, delete: false },
        },
      },
    },
  };
  assert.equal(checkModuleAnyRead({ user: staffUser, moduleKey: 'vendor' }), true);
  assert.equal(
    checkTabPermission({ user: staffUser, moduleKey: 'vendor', tabKey: 'requirements', action: 'read' }),
    true
  );
  assert.equal(
    checkTabPermission({ user: staffUser, moduleKey: 'vendor', tabKey: 'post_requirement', action: 'create' }),
    false
  );
});
