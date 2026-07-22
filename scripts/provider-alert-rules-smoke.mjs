#!/usr/bin/env node
import assert from 'node:assert/strict';
import { evaluateProviderAlerts } from '../apps/api/dist/admin/ops/provider-alerts.js';

process.env.PROVIDER_ALERT_MIN_CALLS = '10';
process.env.PROVIDER_ALERT_FAILURE_RATE_WARNING = '0.1';
process.env.PROVIDER_ALERT_FAILURE_RATE_CRITICAL = '0.25';
process.env.PROVIDER_ALERT_P95_LATENCY_WARNING_MS = '30000';
process.env.PROVIDER_ALERT_P95_LATENCY_CRITICAL_MS = '60000';
process.env.PROVIDER_ALERT_TRANSIENT_RATE_WARNING = '0.15';
process.env.PROVIDER_ALERT_TRANSIENT_RATE_CRITICAL = '0.3';
process.env.PROVIDER_ALERT_DISTRIBUTED_DEGRADED_CRITICAL_COUNT = '3';

const healthy = evaluateProviderAlerts({
  terminalCalls: 20,
  failedCalls: 1,
  p95LatencyMs: 10_000,
  latencySampleSize: 20,
  httpAttempts: 30,
  transientErrors: 2,
  distributedDegradedCalls: 0,
});
assert.equal(healthy.status, 'healthy');
assert.equal(healthy.activeCount, 0);

const warning = evaluateProviderAlerts({
  terminalCalls: 20,
  failedCalls: 3,
  p95LatencyMs: 35_000,
  latencySampleSize: 20,
  httpAttempts: 20,
  transientErrors: 4,
  distributedDegradedCalls: 1,
});
assert.equal(warning.status, 'warning');
assert.deepEqual(
  new Set(warning.alerts.map((item) => item.code)),
  new Set([
    'PROVIDER_FAILURE_RATE',
    'PROVIDER_P95_LATENCY',
    'PROVIDER_TRANSIENT_ERROR_RATE',
    'PROVIDER_DISTRIBUTED_CONCURRENCY_DEGRADED',
  ]),
);

const critical = evaluateProviderAlerts({
  terminalCalls: 20,
  failedCalls: 6,
  p95LatencyMs: 70_000,
  latencySampleSize: 20,
  httpAttempts: 20,
  transientErrors: 7,
  distributedDegradedCalls: 3,
});
assert.equal(critical.status, 'critical');
assert.ok(critical.alerts.every((item) => item.severity === 'critical'));

const insufficientSamples = evaluateProviderAlerts({
  terminalCalls: 2,
  failedCalls: 2,
  p95LatencyMs: 90_000,
  latencySampleSize: 2,
  httpAttempts: 2,
  transientErrors: 2,
  distributedDegradedCalls: 0,
});
assert.equal(insufficientSamples.status, 'healthy');

console.log('[PASS] Provider alert thresholds and minimum sample protection');
