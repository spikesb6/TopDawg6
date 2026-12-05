/**
 * Portico engine stress harness.
 * Run: npm run stress
 */
import { performance } from 'node:perf_hooks'
import { INITIAL_BALANCES, INITIAL_UPGRADES } from '../src/data/seed'
import { buildAlerts, buildRentInsights, buildTenantPatterns } from '../src/lib/insights'
import { buildStressBundle } from '../src/lib/stressData'

function bench<T>(fn: () => T) {
  const start = performance.now()
  const result = fn()
  return { ms: performance.now() - start, result }
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message)
}

const sizes = [
  { tenants: 50, months: 24, requests: 100 },
  { tenants: 120, months: 24, requests: 240 },
  { tenants: 300, months: 24, requests: 600 },
  { tenants: 500, months: 36, requests: 1000 },
]

console.log('Portico stress test — insights engine\n')
console.log(
  'tenants'.padStart(8),
  'payments'.padStart(10),
  'patterns'.padStart(10),
  'insights'.padStart(10),
  'alerts'.padStart(10),
  'alert#'.padStart(8),
  'ok',
)

const failures: string[] = []

for (const size of sizes) {
  const bundle = buildStressBundle({
    tenantCount: size.tenants,
    months: size.months,
    requestCount: size.requests,
  })

  const patterns = bench(() => buildTenantPatterns(bundle.payments, bundle.tenants))
  const insights = bench(() =>
    buildRentInsights(bundle.payments, INITIAL_UPGRADES, bundle.tenants),
  )
  const alerts = bench(() =>
    buildAlerts({
      payments: bundle.payments,
      requests: bundle.requests,
      balances: INITIAL_BALANCES,
      tenants: bundle.tenants,
    }),
  )

  let passed = true
  try {
    assert(patterns.result.length === size.tenants, 'pattern count mismatch')
    assert(insights.result.length === size.tenants, 'insight count mismatch')
    assert(alerts.result.length > 0, 'expected alerts under stress')
    assert(
      patterns.result.every((p) => p.reliability >= 15 && p.reliability <= 100),
      'reliability out of range',
    )
    const totalMs = patterns.ms + insights.ms + alerts.ms
    const budget = size.tenants >= 500 ? 2500 : size.tenants >= 300 ? 1200 : 500
    assert(totalMs < budget, `compute too slow: ${Math.round(totalMs)}ms > ${budget}ms budget`)
  } catch (err) {
    passed = false
    failures.push(`${size.tenants}t: ${(err as Error).message}`)
  }

  console.log(
    String(size.tenants).padStart(8),
    String(bundle.payments.length).padStart(10),
    `${Math.round(patterns.ms)}ms`.padStart(10),
    `${Math.round(insights.ms)}ms`.padStart(10),
    `${Math.round(alerts.ms)}ms`.padStart(10),
    String(alerts.result.length).padStart(8),
    passed ? 'PASS' : 'FAIL',
  )
}

const warm = buildStressBundle({ tenantCount: 120, months: 24, requestCount: 240 })
const burstStart = performance.now()
for (let i = 0; i < 25; i++) {
  buildTenantPatterns(warm.payments, warm.tenants)
  buildRentInsights(warm.payments, INITIAL_UPGRADES, warm.tenants)
  buildAlerts({
    payments: warm.payments,
    requests: warm.requests,
    balances: INITIAL_BALANCES,
    tenants: warm.tenants,
  })
}
const burstMs = performance.now() - burstStart
const burstAvg = burstMs / 25
console.log(
  `\nBurst 25× (120 tenants / 24 mo): total ${Math.round(burstMs)}ms · avg ${burstAvg.toFixed(1)}ms`,
)
if (burstAvg > 80) {
  failures.push(`burst avg too slow: ${burstAvg.toFixed(1)}ms`)
}

console.log('')
if (failures.length) {
  console.error('STRESS FAILURES:')
  for (const f of failures) console.error(' -', f)
  process.exit(1)
}

console.log('STRESS PASS — engine stayed within budgets.')
