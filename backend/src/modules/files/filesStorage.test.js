import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import {
  deleteFileFromStorage,
  detectDefaultDriverMode,
  getMediaRootDir,
  saveFileToStorage,
} from './storageDriver.js';
import { uploadShopFiles } from './filesController.js';
import { getWorkspaceAlerts } from '../fms/fmsAutomationService.js';

const testShopDirsToClean = [];

afterEach(() => {
  delete process.env.GCS_BUCKET;
  delete process.env.S3_BUCKET;
  while (testShopDirsToClean.length > 0) {
    const dir = testShopDirsToClean.pop();
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
});

describe('Storage Driver & Local Staging Resilience', () => {
  it('defaults to LOCAL_DEV when no GCS or S3 env config is present', () => {
    delete process.env.GCS_BUCKET;
    delete process.env.S3_BUCKET;
    assert.equal(detectDefaultDriverMode(), 'LOCAL_DEV');
  });

  it('auto-creates local staging directory, writes uploaded bytes cleanly, and cleans up under LOCAL_DEV', async () => {
    const testShopId = `test-unit-${Date.now()}`;
    const mediaRoot = getMediaRootDir();
    testShopDirsToClean.push(path.join(mediaRoot, testShopId));

    const saved = await saveFileToStorage({
      shopId: testShopId,
      module: 'designs',
      entityRef: 'req-001',
      originalName: 'sample-ring.png',
      mimeType: 'image/png',
      buffer: Buffer.from('png-bytes-sample'),
      driverConfig: { driver_mode: 'LOCAL_DEV' },
    });

    assert.equal(saved.storageDriver, 'LOCAL_DEV');
    const writtenPath = path.join(mediaRoot, saved.relativePath);
    assert.equal(fs.existsSync(writtenPath), true);
    assert.match(saved.publicUrl, /^\/api\/files\/raw\?path=/);

    await deleteFileFromStorage({
      relativePath: saved.relativePath,
      storageDriver: 'LOCAL_DEV',
    });
    assert.equal(fs.existsSync(writtenPath), false);
  });

  it('returns structured error metadata when upload buffer is missing/invalid', async () => {
    await assert.rejects(
      () =>
        saveFileToStorage({
          shopId: 'shop-test-1',
          module: 'designs',
          originalName: 'empty.png',
          mimeType: 'image/png',
          buffer: null,
          driverConfig: { driver_mode: 'LOCAL_DEV' },
        }),
      (err) => Number(err.statusCode) === 400 && err.code === 'STORAGE_EMPTY_BUFFER' && Boolean(err.details)
    );
  });

  it('returns structured error metadata when Google Drive OAuth credentials are missing', async () => {
    await assert.rejects(
      () =>
        saveFileToStorage({
          shopId: 'shop-test-1',
          module: 'designs',
          originalName: 'sample.png',
          mimeType: 'image/png',
          buffer: Buffer.from('sample'),
          driverConfig: { driver_mode: 'GOOGLE_DRIVE' },
        }),
      (err) => Number(err.statusCode) >= 400 && Boolean(err.code) && Boolean(err.details)
    );
  });

  it('returns structured error metadata when explicit GCS config lacks bucket', async () => {
    await assert.rejects(
      () =>
        saveFileToStorage({
          shopId: 'shop-test-1',
          module: 'designs',
          originalName: 'sample.png',
          mimeType: 'image/png',
          buffer: Buffer.from('sample'),
          driverConfig: { driver_mode: 'GCS', has_explicit_gcs_config: true, gcs_bucket: '' },
        }),
      (err) => Number(err.statusCode) >= 400 && Boolean(err.code) && Boolean(err.details)
    );
  });

  it('uploadShopFiles catches downstream errors and returns structured { error, details, code, message } JSON', async () => {
    let statusCode = 200;
    let body = null;
    const req = { shopId: '', files: [], body: {} };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      },
    };

    await uploadShopFiles(req, res);
    assert.ok(statusCode >= 400);
    assert.equal(body?.success, false);
    assert.equal(typeof body?.error, 'string');
    assert.ok(body?.error.length > 0);
    assert.ok('details' in (body || {}));
    assert.equal(typeof body?.message, 'string');
  });
});

describe('FMS Workspace Alerts Guard', () => {
  it('returns empty alerts payload gracefully instead of 500 when shopId is missing', async () => {
    let statusCode = 200;
    let body = null;
    const req = { shopId: '', user: { id: 'u1', role: 'ADMIN' } };
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      },
    };

    await getWorkspaceAlerts(req, res);
    assert.equal(statusCode, 200);
    assert.equal(body?.success, true);
    assert.ok(Array.isArray(body?.notifications));
    assert.ok(Array.isArray(body?.approvals));
    assert.equal(body.unread_count, 0);
    assert.equal(body.pending_approvals_count, 0);
  });
});
