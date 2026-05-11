/**
 * AgentLedger — Smoke Tests
 * Run: node tests/test-proxy.js
 */

const { CostTracker } = require("../src/cost-tracker");
const { KillSwitch } = require("../src/kill-switch");

let passed = 0;
let failed = 0;

function assert(condition, name) {
  if (condition) {
    console.log(`  ✅ ${name}`);
    passed++;
  } else {
    console.log(`  ❌ ${name}`);
    failed++;
  }
}

// ── Cost Tracker Tests ──
console.log("\n🧮 Cost Tracker Tests");

const ct = new CostTracker();

const gpt4oCost = ct.calculate("gpt-4o", 1000, 500);
assert(gpt4oCost > 0, `GPT-4o cost calculated: $${gpt4oCost.toFixed(6)}`);

const miniCost = ct.calculate("gpt-4o-mini", 1000, 500);
assert(miniCost < gpt4oCost, `GPT-4o-mini cheaper than GPT-4o: $${miniCost.toFixed(6)} < $${gpt4oCost.toFixed(6)}`);

const claudeCost = ct.calculate("claude-3-opus", 1000, 500);
assert(claudeCost > 0, `Claude Opus cost calculated: $${claudeCost.toFixed(6)}`);

const unknownCost = ct.calculate("some-unknown-model", 1000, 500);
assert(unknownCost > 0, `Unknown model uses default pricing: $${unknownCost.toFixed(6)}`);

const breakdown = ct.getModelBreakdown();
assert(breakdown.length === 4, `Model breakdown has ${breakdown.length} entries`);

// ── Kill Switch Tests ──
console.log("\n🚨 Kill Switch Tests");

const ks = new KillSwitch({ maxCallsPerMinute: 5, maxCallsPerSession: 10, cooldownSeconds: 10 });
const sessions = new Map();

// Normal operation
sessions.set("agent-1", { calls: 3, startTime: Date.now(), totalTokens: 1000 });
let result = ks.check("agent-1", sessions);
assert(!result.killed, "Normal operation — agent not killed");

// Exceed session limit
sessions.set("agent-2", { calls: 15, startTime: Date.now(), totalTokens: 5000 });
result = ks.check("agent-2", sessions);
assert(result.killed, `Session limit kill: ${result.reason}`);

// Check cooldown
result = ks.check("agent-2", sessions);
assert(result.killed, "Killed agent stays killed during cooldown");

// Release agent
ks.release("agent-2");
sessions.set("agent-2", { calls: 1, startTime: Date.now(), totalTokens: 100 });
result = ks.check("agent-2", sessions);
assert(!result.killed, "Released agent can run again");

// Repetitive prompt detection
for (let i = 0; i < 12; i++) {
  ks.recordCall("agent-3", 100, "same-hash-abc");
}
// The recordCall itself returns kill status on repetition
const lastRecord = ks.recordCall("agent-3", 100, "same-hash-abc");
// Check that incidents were logged
const incidents = ks.getIncidents();
assert(incidents.length > 0, `Incidents logged: ${incidents.length}`);

// Status check
const status = ks.getStatus();
assert(typeof status === "object", "Status returns object");

// Reset
ks.reset();
assert(ks.getStatus()["agent-2"] === undefined, "Reset clears all tracking");

// ── Summary ──
console.log(`\n${"═".repeat(40)}`);
console.log(`  Results: ${passed} passed, ${failed} failed`);
console.log(`${"═".repeat(40)}\n`);

process.exit(failed > 0 ? 1 : 0);
