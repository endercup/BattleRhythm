import { getDefaultSimScenarios, runSimScenario, type SimSummary } from './simulator.ts';

function formatRow(r: SimSummary): string {
  return [
    r.name.padEnd(48),
    String(r.matches).padStart(3),
    `${r.p1WinRatePct.toFixed(1)}%`.padStart(6),
    `${r.p1AvgMatchScore.toFixed(2)} vs ${r.p2AvgMatchScore.toFixed(2)}`.padStart(16),
    `${r.avgAPPerSec.toFixed(2)}`.padStart(6),
    `${r.cancelRatioPct.toFixed(1)}%`.padStart(7),
    `${r.avgJunkSpawnedPerPlayer.toFixed(1)}`.padStart(7),
    `${r.junkClearRatePct.toFixed(1)}%`.padStart(7),
    `${r.avgPeakMergedNPS.toFixed(1)}`.padStart(6),
    `${r.reboundChargeRatioPct.toFixed(1)}%`.padStart(7),
    `${r.overflowRatePct.toFixed(1)}%`.padStart(6),
    String(r.auditViolations).padStart(4),
  ].join(' | ');
}

console.log('=== BattleRhythm Balance Simulation Suite ===\n');
const header = [
  'Scenario'.padEnd(48),
  'N'.padStart(3),
  'P1 Win'.padStart(6),
  'MatchScore P1/P2'.padStart(16),
  'AP/s'.padStart(6),
  'Cancel%'.padStart(7),
  'Junk/P'.padStart(7),
  'Clear%'.padStart(7),
  'PkNPS'.padStart(6),
  'Rebnd%'.padStart(7),
  'Ovfl%'.padStart(6),
  'Viol'.padStart(4),
].join(' | ');

console.log(header);
console.log('-'.repeat(header.length));

const results: SimSummary[] = [];
for (const sc of getDefaultSimScenarios()) {
  const sum = runSimScenario(sc);
  results.push(sum);
  console.log(formatRow(sum));
}

const totalViol = results.reduce((s, r) => s + r.auditViolations, 0);
console.log(`\nTotal Matches Simulated: ${results.reduce((s, r) => s + r.matches, 0)}`);
console.log(`Total Chart Audit Violations: ${totalViol}`);
