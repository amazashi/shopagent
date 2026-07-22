export type ProviderAlertSeverity = 'warning' | 'critical';

export type ProviderAlert = {
  code: string;
  severity: ProviderAlertSeverity;
  value: number;
  threshold: number;
  message: string;
};

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function evaluateProviderAlerts(input: {
  terminalCalls: number;
  failedCalls: number;
  p95LatencyMs: number | null;
  latencySampleSize: number;
  httpAttempts: number;
  transientErrors: number;
  distributedDegradedCalls: number;
}) {
  const thresholds = {
    minCalls: Math.floor(positiveNumber(process.env.PROVIDER_ALERT_MIN_CALLS, 10)),
    failureRateWarning: positiveNumber(
      process.env.PROVIDER_ALERT_FAILURE_RATE_WARNING,
      0.1,
    ),
    failureRateCritical: positiveNumber(
      process.env.PROVIDER_ALERT_FAILURE_RATE_CRITICAL,
      0.25,
    ),
    p95LatencyWarningMs: positiveNumber(
      process.env.PROVIDER_ALERT_P95_LATENCY_WARNING_MS,
      30_000,
    ),
    p95LatencyCriticalMs: positiveNumber(
      process.env.PROVIDER_ALERT_P95_LATENCY_CRITICAL_MS,
      60_000,
    ),
    transientRateWarning: positiveNumber(
      process.env.PROVIDER_ALERT_TRANSIENT_RATE_WARNING,
      0.15,
    ),
    transientRateCritical: positiveNumber(
      process.env.PROVIDER_ALERT_TRANSIENT_RATE_CRITICAL,
      0.3,
    ),
    distributedDegradedCriticalCount: Math.floor(
      positiveNumber(process.env.PROVIDER_ALERT_DISTRIBUTED_DEGRADED_CRITICAL_COUNT, 3),
    ),
  };
  const alerts: ProviderAlert[] = [];
  const failureRate =
    input.terminalCalls > 0 ? input.failedCalls / input.terminalCalls : null;
  const transientRate =
    input.httpAttempts > 0 ? input.transientErrors / input.httpAttempts : null;

  if (input.terminalCalls >= thresholds.minCalls && failureRate != null) {
    const threshold =
      failureRate >= thresholds.failureRateCritical
        ? thresholds.failureRateCritical
        : thresholds.failureRateWarning;
    if (failureRate >= threshold) {
      const severity =
        failureRate >= thresholds.failureRateCritical ? 'critical' : 'warning';
      alerts.push({
        code: 'PROVIDER_FAILURE_RATE',
        severity,
        value: Number(failureRate.toFixed(4)),
        threshold,
        message: `Provider terminal failure rate is ${(failureRate * 100).toFixed(1)}%`,
      });
    }
  }

  if (
    input.latencySampleSize >= thresholds.minCalls &&
    input.p95LatencyMs != null &&
    input.p95LatencyMs >= thresholds.p95LatencyWarningMs
  ) {
    const severity =
      input.p95LatencyMs >= thresholds.p95LatencyCriticalMs ? 'critical' : 'warning';
    alerts.push({
      code: 'PROVIDER_P95_LATENCY',
      severity,
      value: input.p95LatencyMs,
      threshold:
        severity === 'critical'
          ? thresholds.p95LatencyCriticalMs
          : thresholds.p95LatencyWarningMs,
      message: `Provider P95 latency is ${input.p95LatencyMs}ms`,
    });
  }

  if (
    input.httpAttempts >= thresholds.minCalls &&
    transientRate != null &&
    transientRate >= thresholds.transientRateWarning
  ) {
    const severity =
      transientRate >= thresholds.transientRateCritical ? 'critical' : 'warning';
    alerts.push({
      code: 'PROVIDER_TRANSIENT_ERROR_RATE',
      severity,
      value: Number(transientRate.toFixed(4)),
      threshold:
        severity === 'critical'
          ? thresholds.transientRateCritical
          : thresholds.transientRateWarning,
      message: `Provider transient HTTP/network error rate is ${(transientRate * 100).toFixed(1)}%`,
    });
  }

  if (input.distributedDegradedCalls > 0) {
    const severity =
      input.distributedDegradedCalls >= thresholds.distributedDegradedCriticalCount
        ? 'critical'
        : 'warning';
    alerts.push({
      code: 'PROVIDER_DISTRIBUTED_CONCURRENCY_DEGRADED',
      severity,
      value: input.distributedDegradedCalls,
      threshold:
        severity === 'critical' ? thresholds.distributedDegradedCriticalCount : 1,
      message: `${input.distributedDegradedCalls} Provider calls used local-only concurrency fallback`,
    });
  }

  return {
    status: alerts.some((item) => item.severity === 'critical')
      ? 'critical'
      : alerts.length > 0
        ? 'warning'
        : 'healthy',
    activeCount: alerts.length,
    alerts,
    signals: {
      terminalCalls: input.terminalCalls,
      failedCalls: input.failedCalls,
      failureRate: failureRate == null ? null : Number(failureRate.toFixed(4)),
      transientRate: transientRate == null ? null : Number(transientRate.toFixed(4)),
      transientErrors: input.transientErrors,
      httpAttempts: input.httpAttempts,
      distributedDegradedCalls: input.distributedDegradedCalls,
    },
    thresholds,
  };
}
