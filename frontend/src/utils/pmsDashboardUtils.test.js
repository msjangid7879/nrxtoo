import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildJobDateTrendSeries, computePmsAggregates } from './pmsDashboardUtils.js';

describe('buildJobDateTrendSeries', () => {
  const sampleJobs = [
    { id: 1, order_date: '2026-12-30', prod_date: '2026-12-30', created_at: '2026-12-30T10:00:00Z', job_pcs: 2 },
    { id: 2, order_date: '2026-12-28', prod_date: '2026-12-29', created_at: '2026-12-28T08:00:00Z', job_pcs: 1 },
    { id: 3, order_date: '2026-12-30', prod_date: '2027-01-03', created_at: '2026-12-30T12:00:00Z', job_pcs: 3 },
    { id: 4, order_date: '2027-01-04', prod_date: '2027-01-04', created_at: '2027-01-04T09:00:00Z', job_pcs: 1 },
    { id: 5, order_date: '2026-11-15', prod_date: '2026-11-16', created_at: '2026-11-15T09:00:00Z', job_pcs: 1 },
  ];

  it('groups by Day with "DD MMM" labels and sorts strictly chronologically', () => {
    const res = buildJobDateTrendSeries(sampleJobs, (j) => j.order_date || j.created_at, 'day');
    assert.deepEqual(
      res.map((r) => [r.bucketKey, r.label, r.job_count]),
      [
        ['2026-11-15', '15 Nov', 1],
        ['2026-12-28', '28 Dec', 1],
        ['2026-12-30', '30 Dec', 2],
        ['2027-01-04', '04 Jan', 1],
      ]
    );
    for (let i = 1; i < res.length; i += 1) {
      assert.ok(res[i].timestamp > res[i - 1].timestamp);
    }
  });

  it('groups by Week starting Monday with "Wk of DD MMM" labels and sorts across year boundary', () => {
    // 2026-12-28 (Mon), 2026-12-29 (Tue), 2026-12-30 (Wed), 2027-01-03 (Sun) all share Monday 2026-12-28.
    // 2027-01-04 (Mon) starts the next week ("Wk of 04 Jan"), after "Wk of 28 Dec".
    const res = buildJobDateTrendSeries(sampleJobs, (j) => j.prod_date || j.created_at, 'week');
    assert.deepEqual(
      res.map((r) => [r.bucketKey, r.label, r.job_count]),
      [
        ['2026-11-16', 'Wk of 16 Nov', 1],
        ['2026-12-28', 'Wk of 28 Dec', 3],
        ['2027-01-04', 'Wk of 04 Jan', 1],
      ]
    );
    for (let i = 1; i < res.length; i += 1) {
      assert.ok(res[i].timestamp > res[i - 1].timestamp);
    }
  });

  it('groups by Month with "MMM YYYY" labels matching computePmsAggregates', () => {
    const res = buildJobDateTrendSeries(sampleJobs, (j) => j.order_date || j.created_at, 'month');
    const agg = computePmsAggregates(sampleJobs);
    assert.deepEqual(
      res.map((r) => ({ label: r.label, job_count: r.job_count, pcs_count: r.pcs_count })),
      agg.order_trend.map((r) => ({ label: r.label, job_count: r.job_count, pcs_count: r.pcs_count }))
    );
    assert.deepEqual(
      res.map((r) => [r.label, r.job_count]),
      [
        ['Nov 2026', 1],
        ['Dec 2026', 3],
        ['Jan 2027', 1],
      ]
    );
  });

  it('handles single-point, empty, multi-year, and invalid dates safely without crashing', () => {
    assert.deepEqual(buildJobDateTrendSeries([], 'order_date', 'day'), []);
    const partial = [
      { id: 10, order_date: null, created_at: null },
      { id: 11, order_date: 'invalid-date', created_at: '' },
      { id: 12, order_date: null, created_at: '2026-12-30T14:20:00Z', job_pcs: 4 },
    ];
    const res = buildJobDateTrendSeries(partial, (j) => j.order_date || j.created_at, 'week');
    assert.equal(res.length, 1);
    assert.equal(res[0].label, 'Wk of 28 Dec');
    assert.equal(res[0].job_count, 1);

    const multiYear = [
      { id: 20, order_date: '2026-12-30', job_pcs: 1 },
      { id: 21, order_date: '2025-12-30', job_pcs: 1 },
    ];
    const dayRes = buildJobDateTrendSeries(multiYear, 'order_date', 'day');
    assert.deepEqual(
      dayRes.map((r) => r.bucketKey),
      ['2025-12-30', '2026-12-30']
    );
  });
});
