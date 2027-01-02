import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OUTSOURCE_CATEGORIES,
  normalizeCategoriesList,
  normalizeCategory,
  normalizeContactIdentifier,
} from './outsourceConstants.js';
import { DEFAULT_SHOP_MODULES } from '../../config/modulesCatalog.js';
import {
  MODULE_NAME_TO_KEY,
  buildEmptyMatrix,
  buildFullAccessMatrix,
  checkModuleAnyRead,
  checkTabPermission,
} from '../../config/modulePermissionsConfig.js';
import { ALLOWED_MODULES } from '../files/storageDriver.js';

test('Outsource Constants: category normalization and deduplication', () => {
  assert.deepEqual(OUTSOURCE_CATEGORIES, [
    'Casting',
    'Filing',
    'Setting',
    'Polishing',
    'Meenakari',
    'Engraving',
    'Others',
  ]);
  assert.equal(normalizeCategory('casting'), 'Casting');
  assert.equal(normalizeCategory(' meenakari '), 'Meenakari');
  assert.deepEqual(
    normalizeCategoriesList(['casting', 'Filing', 'CASTING', 'Polishing']),
    ['Casting', 'Filing', 'Polishing']
  );
  assert.deepEqual(
    normalizeCategoriesList('Setting, Engraving, setting'),
    ['Setting', 'Engraving']
  );
});

test('Outsource Constants: contact identifier normalization for email and mobile', () => {
  const emailRes = normalizeContactIdentifier('  Karigar.Ramesh@Example.COM ');
  assert.equal(emailRes.identifier, 'karigar.ramesh@example.com');
  assert.equal(emailRes.isEmail, true);
  assert.equal(emailRes.email, 'karigar.ramesh@example.com');
  assert.equal(emailRes.mobile, null);

  const mobileRes = normalizeContactIdentifier('+91 98290-12345');
  assert.equal(mobileRes.identifier, '919829012345');
  assert.equal(mobileRes.isEmail, false);
  assert.equal(mobileRes.mobile, '919829012345');
  assert.equal(mobileRes.email, null);
});

test('Outsource Module Wiring: catalog, permissions registry, and cloud storage driver', () => {
  assert.ok(
    DEFAULT_SHOP_MODULES.some((m) => m.key === 'outsource' && m.defaultEnabled === true),
    'outsource module should be registered in DEFAULT_SHOP_MODULES'
  );
  assert.equal(MODULE_NAME_TO_KEY['Outsource'], 'outsource');
  assert.ok(ALLOWED_MODULES.includes('outsource'), 'outsource should be in ALLOWED_MODULES for storageDriver');

  const empty = buildEmptyMatrix();
  assert.ok(empty.outsource?.tabs?.create_job);
  assert.ok(empty.outsource?.tabs?.jobs);
  assert.ok(empty.outsource?.tabs?.partners);

  const full = buildFullAccessMatrix();
  assert.equal(full.outsource.tabs.create_job.create, true);
  assert.equal(full.outsource.tabs.jobs.read, true);
  assert.equal(full.outsource.tabs.partners.update, true);

  const staffUser = {
    role: 'STAFF',
    tab_permissions: {
      outsource: {
        tabs: {
          create_job: { read: false, create: false, update: false, delete: false },
          jobs: { read: true, create: false, update: false, delete: false },
          partners: { read: false, create: false, update: false, delete: false },
        },
      },
    },
  };
  assert.equal(checkModuleAnyRead({ user: staffUser, moduleKey: 'outsource' }), true);
  assert.equal(checkTabPermission({ user: staffUser, moduleKey: 'outsource', tabKey: 'jobs', action: 'read' }), true);
  assert.equal(checkTabPermission({ user: staffUser, moduleKey: 'outsource', tabKey: 'create_job', action: 'create' }), false);
});
