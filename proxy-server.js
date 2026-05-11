/**
 * AgentLedger Proxy Server — MVP
 * 
 * This is the core product: an OpenAI-compatible proxy that tracks costs,
 * enforces budgets, and kills runaway agents automatically.
 * 
 * Usage: Change your OPENAI_BASE_URL to point to this proxy.
 * That's it. Zero code changes in your application.
 */

const express = require("express");
const cors = require("cors");
const { CostTracker } = require("./cost-tracker");
const { KillSwitch } = require("./kill-switch");

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));

// ── In-memory stores (replace with Redis/Postgres in production) ──
const budgets = new Map();       // teamId -> { daily: number, monthly: number }
const spendToday = new Map();    // teamId -> number
const agentSessions = new Map(); // agentId -> { calls: number, startTime, totalTokens }

const costTracker = new CostTracker();
const killSwitch = new KillSwitch();

// ── Middleware: Extract AgentLedger headers ──
function extractConfig(req) {
  return {
    apiKey: req.headers["authorization"],
    teamId: req.headers["x-agentledger-team"] || "default",
    agentId: req.headers["x-agentledger-agent"] || "unknown",
    budgetLimit: parseFloat(req.headers["x-agentledger-budget"]) || Infinity,
    provider: req.headers["x-agentledger-provider"] || "openai",
  };
}

// ── Provider URL mapping ──
const PROVIDER_URLS = {
  openai: "https://api.openai.com",
  anthropic: "https://api.anthropic.com",
  google: "https://generativelanguage.googleapis.com",
  mistral: "https://api.mistral.ai",
};

// ── Budget check middleware ──
function checkBudget(req, res, next) {
  const config = extractConfig(req);
  const currentSpend = spendToday.get(config.teamId) || 0;
  const budget = budgets.get(config.teamId) || { daily: config.budgetLimit };

  if (currentSpend >= budget.daily) {
    return res.status(429).json({
      error: {
        message: `AgentLedger: Budget exceeded. Team "${config.teamId}" has spent $${currentSpend.toFixed(2)} of $${budget.daily.toFixed(2)} daily limit. Request blocked.`,
        type: "agentledger_budget_exceeded",
        code: "budget_exceeded",
        team: config.teamId,
        spent: currentSpend,
        limit: budget.daily,
      }
    });
  }
  next();
}

// ── Kill switch check middleware ──
function checkKillSwitch(req, res, next) {
  const config = extractConfig(req);
  const result = killSwitch.check(config.agentId, agentSessions);

  if (result.killed) {
    return res.status(429).json({
      error: {
        message: `AgentLedger: Kill switch activated for agent "${config.agentId}". Reason: ${result.reason}. Agent terminated to prevent runaway costs.`,
        type: "agentledger_kill_switch",
        code: "agent_killed",
        agent: config.agentId,
        reason: result.reason,
        stats: result.stats,
      }
    });
  }
  next();
}

// ── Main proxy route: /v1/* ──
app.all("/v1/*", checkBudget, checkKillSwitch, async (req, res) => {
  const config = extractConfig(req);
  const startTime = Date.now();
  const path = req.path; // e.g., /v1/chat/completions

  // Track this call in the session
  const session = agentSessions.get(config.agentId) || { calls: 0, startTime: Date.now(), totalTokens: 0 };
  session.calls += 1;
  agentSessions.set(config.agentId, session);

  try {
    const providerUrl = PROVIDER_URLS[config.provider] || PROVIDER_URLS.openai;
    const targetUrl = `${providerUrl}${path}`;

    // Forward the request to the actual LLM provider
    const response = await fetch(targetUrl, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        "Authorization": config.apiKey,
      },
      body: req.method !== "GET" ? JSON.stringify(req.body) : undefined,
    });

    const data = await response.json();
    const latency = Date.now() - startTime;

    // Calculate cost
    const usage = data.usage || {};
    const model = req.body?.model || data.model || "unknown";
    const cost = costTracker.calculate(model, usage.prompt_tokens || 0, usage.completion_tokens || 0);

    // Update spend tracking
    const currentSpend = (spendToday.get(config.teamId) || 0) + cost;
    spendToday.set(config.teamId, currentSpend);

    // Update session tracking
    session.totalTokens += (usage.total_tokens || 0);
    agentSessions.set(config.agentId, session);

    // Log the request (async — in production, push to queue)
    const logEntry = {
      timestamp: new Date().toISOString(),
      team: config.teamId,
      agent: config.agentId,
      model,
      promptTokens: usage.prompt_tokens || 0,
      completionTokens: usage.completion_tokens || 0,
      cost,
      latency,
      sessionCalls: session.calls,
      dailySpend: currentSpend,
    };
    console.log("[AgentLedger]", JSON.stringify(logEntry));

    // Add AgentLedger headers to response
    res.set({
      "X-AgentLedger-Cost": cost.toFixed(6),
      "X-AgentLedger-Daily-Spend": currentSpend.toFixed(4),
      "X-AgentLedger-Session-Calls": session.calls.toString(),
      "X-AgentLedger-Latency-Added": `${Date.now() - startTime - latency}ms`,
    });

    // Check if we should warn about approaching budget
    const budget = budgets.get(config.teamId) || { daily: config.budgetLimit };
    if (currentSpend > budget.daily * 0.8 && currentSpend < budget.daily) {
      res.set("X-AgentLedger-Warning", `Budget 80% consumed: $${currentSpend.toFixed(2)} / $${budget.daily.toFixed(2)}`);
    }

    res.status(response.status).json(data);

  } catch (error) {
    console.error("[AgentLedger] Proxy error:", error.message);
    res.status(502).json({
      error: {
        message: `AgentLedger: Proxy error — ${error.message}`,
        type: "agentledger_proxy_error",
        code: "proxy_error",
      }
    });
  }
});

// ── Dashboard API routes ──

// Get current spend overview
app.get("/api/overview", (req, res) => {
  const teams = [];
  for (const [teamId, spent] of spendToday) {
    const budget = budgets.get(teamId) || { daily: Infinity };
    teams.push({ teamId, spent, budget: budget.daily, pct: (spent / budget.daily) * 100 });
  }
  const agents = [];
  for (const [agentId, session] of agentSessions) {
    agents.push({ agentId, calls: session.calls, tokens: session.totalTokens, startTime: session.startTime });
  }
  res.json({ teams, agents, totalSpend: [...spendToday.values()].reduce((a, b) => a + b, 0) });
});

// Set budget
app.post("/api/budgets", (req, res) => {
  const { teamId, daily, monthly } = req.body;
  budgets.set(teamId, { daily: daily || Infinity, monthly: monthly || Infinity });
  res.json({ success: true, teamId, budget: budgets.get(teamId) });
});

// Get incidents (kill switches, budget hits)
app.get("/api/incidents", (req, res) => {
  res.json({ incidents: killSwitch.getIncidents() });
});

// Reset daily spend (call via cron at midnight)
app.post("/api/reset-daily", (req, res) => {
  spendToday.clear();
  agentSessions.clear();
  killSwitch.reset();
  res.json({ success: true, message: "Daily counters reset" });
});

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", uptime: process.uptime(), version: "0.1.0" });
});

// ── Start server ──
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`
  ╔══════════════════════════════════════════╗
  ║         AgentLedger Proxy v0.1.0         ║
  ║──────────────────────────────────────────║
  ║  Proxy:     http://localhost:${PORT}/v1     ║
  ║  Dashboard: http://localhost:${PORT}/api    ║
  ║  Health:    http://localhost:${PORT}/health  ║
  ╚══════════════════════════════════════════╝
  `);
});

module.exports = app;
