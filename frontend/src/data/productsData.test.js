import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS_DATA } from './productsData.js';

describe('PRODUCTS_DATA structural consistency', () => {
  it('includes all 11 modules with standardized stats, 1-line capability summaries, 4-step flows, and routes', () => {
    assert.equal(PRODUCTS_DATA.length, 11);

    for (const product of PRODUCTS_DATA) {
      assert.ok(product.slug, 'Missing slug');
      assert.ok(product.title, `Missing title for ${product.slug}`);
      assert.ok(Array.isArray(product.routes) && product.routes.length >= 1, `Missing routes for ${product.slug}`);
      for (const route of product.routes) {
        assert.ok(route.startsWith('/'), `Route must start with / on ${product.slug}: ${route}`);
      }

      assert.equal(product.stats?.length, 4, `Expected 4 stats on ${product.slug}`);

      assert.equal(product.keyFeatures?.length, 4, `Expected 4 keyFeatures on ${product.slug}`);
      for (const kf of product.keyFeatures) {
        assert.ok(kf.title, `Missing keyFeature title on ${product.slug}`);
        assert.ok(kf.summary, `Missing 1-line summary on ${product.slug} -> ${kf.title}`);
        assert.ok(kf.summary.length <= 80, `Summary too long on ${product.slug} -> ${kf.title}: ${kf.summary}`);
        assert.ok(kf.description, `Missing description on ${product.slug} -> ${kf.title}`);
        assert.ok(kf.icon, `Missing icon on ${product.slug} -> ${kf.title}`);
      }

      assert.equal(product.howItWorks?.length, 4, `Expected 4 howItWorks steps on ${product.slug}`);
      assert.deepEqual(
        product.howItWorks.map((s) => s.step),
        ['01', '02', '03', '04'],
        `Expected steps 01-04 on ${product.slug}`
      );

      assert.ok(
        Array.isArray(product.specifications) && product.specifications.length >= 3,
        `Expected >= 3 specifications on ${product.slug}`
      );
    }
  });
});
