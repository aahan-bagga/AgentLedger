import { useState, useEffect, useCallback } from "react";

const COLORS = {
  bg: "#07080A", bg2: "#0C0E12", bg3: "#12151B", bg4: "#1A1E26",
  text: "#E8EAED", text2: "#9AA0AB", text3: "#5E6572",
  green: "#00E87B", red: "#FF4D6A", amber: "#FFAA2C", blue: "#3B82F6",
  border: "#1E2330", border2: "#2A3040"
};

const agents = [
  { id: 1, name: "order-processor", status: "running", model: "gpt-4o", spend: 34.20, runs: 1847, avgCost: 0.019, trend: -12 },
  { id: 2, name: "support-bot-v3", status: "running", model: "claude-sonnet", spend: 67.80, runs: 3201, avgCost: 0.021, trend: 8 },
  { id: 3, name: "data-enrichment", status: "budget_paused", model: "gpt-4o", spend: 50.00, runs: 892, avgCost: 0.056, trend: 45 },
  { id: 4, name: "content-writer", status: "running", model: "gpt-4o-mini", spend: 12.40, runs: 5620, avgCost: 0.002, trend: -3 },
  { id: 5, name: "code-reviewer", status: "killed", model: "claude-opus", spend: 12.40, runs: 47, avgCost: 0.264, trend: 847 },
  { id: 6, name: "lead-qualifier", status: "running", model: "gpt-4o-mini", spend: 8.90, runs: 2340, avgCost: 0.004, trend: -18 },
  { id: 7, name: "invoice-parser", status: "running", model: "claude-haiku", spend: 3.20, runs: 8901, avgCost: 0.0004, trend: -5 },
  { id: 8, name: "fraud-detector", status: "running", model: "gpt-4o", spend: 89.50, runs: 4102, avgCost: 0.022, trend: 2 },
];

const incidents = [
  { time: "2 min ago", agent: "code-reviewer", type: "KILL SWITCH", detail: "Recursive loop detected — 47 calls in 3 min. Terminated. Saved est. $877.", severity: "critical" },
  { time: "1 hr ago", agent: "data-enrichment", type: "BUDGET HIT", detail: "Daily budget of $50 reached. Agent paused until tomorrow.", severity: "warning" },
  { time: "3 hrs ago", agent: "support-bot-v3", type: "ANOMALY", detail: "Token burn rate 3.2x above baseline. Monitoring.", severity: "info" },
  { time: "6 hrs ago", agent: "order-processor", type: "MODEL ROUTED", detail: "1,204 simple queries routed to gpt-4o-mini. Saved $18.40.", severity: "success" },
  { time: "Yesterday", agent: "fraud-detector", type: "BUDGET WARNING", detail: "75% of daily budget consumed by 2 PM. Alert sent to #ops-ai.", severity: "warning" },
];

const dailySpend = [420,380,510,390,680,450,520,890,340,410,380,360,340,310,290,380,420,350,310,290,340,380,350,320,300,280,310,290];

const StatusBadge = ({ status }) => {
  const map = {
    running: { bg: "rgba(0,232,123,0.12)", color: COLORS.green, label: "Running" },
    budget_paused: { bg: "rgba(255,170,44,0.12)", color: COLORS.amber, label: "Budget Paused" },
    killed: { bg: "rgba(255,77,106,0.12)", color: COLORS.red, label: "Killed" },
  };
  const s = map[status] || map.running;
  return (
    <span style={{ background: s.bg, color: s.color, padding: "3px 10px", borderRadius: 4, fontSize: 11, fontWeight: 600, fontFamily: "monospace", whiteSpace: "nowrap" }}>
      {status === "running" && "● "}{s.label}
    </span>
  );
};

const SeverityDot = ({ severity }) => {
  const c = { critical: COLORS.red, warning: COLORS.amber, info: COLORS.blue, success: COLORS.green }[severity];
  return <span style={{ width: 8, height: 8, borderRadius: "50%", background: c, display: "inline-block", flexShrink: 0 }} />;
};

const MiniBar = ({ value, max, color }) => (
  <div style={{ height: 6, background: COLORS.bg4, borderRadius: 3, overflow: "hidden", width: "100%" }}>
    <div style={{ height: "100%", width: `${Math.min((value / max) * 100, 100)}%`, background: color, borderRadius: 3, transition: "width 0.8s ease" }} />
  </div>
);

const SparkChart = ({ data, height = 40, color = COLORS.green }) => {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const w = 200;
  const points = data.map((v, i) => `${(i / (data.length - 1)) * w},${height - ((v - min) / range) * (height - 4) - 2}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${height}`} style={{ width: "100%", height }}>
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

const Card = ({ children, style: s, ...props }) => (
  <div style={{ background: COLORS.bg2, border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: 20, ...s }} {...props}>
    {children}
  </div>
);

const MetricCard = ({ label, value, change, changeDir, suffix = "" }) => (
  <Card>
    <div style={{ fontSize: 11, color: COLORS.text3, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 6 }}>{label}</div>
    <div style={{ fontSize: 28, fontWeight: 700, fontFamily: "monospace", letterSpacing: "-0.02em", color: COLORS.text }}>{value}{suffix && <span style={{ fontSize: 14, color: COLORS.text3, fontWeight: 400 }}>{suffix}</span>}</div>
    {change && (
      <div style={{ fontSize: 12, fontFamily: "monospace", marginTop: 4, color: changeDir === "down" ? COLORS.green : changeDir === "up" ? COLORS.red : COLORS.text3 }}>
        {changeDir === "down" ? "↓" : "↑"} {change}
      </div>
    )}
  </Card>
);

export default function Dashboard() {
  const [tab, setTab] = useState("overview");
  const [liveSpend, setLiveSpend] = useState(278.40);
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const i1 = setInterval(() => setLiveSpend(s => s + (Math.random() * 0.03)), 1500);
    const i2 = setInterval(() => setTime(new Date()), 1000);
    return () => { clearInterval(i1); clearInterval(i2); };
  }, []);

  const tabs = ["overview", "agents", "incidents", "budgets"];
  const totalBudget = 500;
  const totalSpent = agents.reduce((s, a) => s + a.spend, 0);

  return (
    <div style={{ minHeight: "100vh", background: COLORS.bg, color: COLORS.text, fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      {/* TOP BAR */}
      <div style={{ borderBottom: `1px solid ${COLORS.border}`, padding: "12px 24px", display: "flex", justifyContent: "space-between", alignItems: "center", background: COLORS.bg2 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 30, height: 30, borderRadius: 7, background: COLORS.green, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "monospace", fontWeight: 700, color: COLORS.bg, fontSize: 12 }}>AL</div>
          <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: "-0.02em" }}>AgentLedger</span>
          <span style={{ fontSize: 11, color: COLORS.text3, marginLeft: 8, fontFamily: "monospace", padding: "2px 8px", background: COLORS.bg4, borderRadius: 4 }}>DEMO</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <span style={{ fontSize: 12, fontFamily: "monospace", color: COLORS.green }}>● Live</span>
          <span style={{ fontSize: 12, fontFamily: "monospace", color: COLORS.text3 }}>{time.toLocaleTimeString()}</span>
          <div style={{ width: 32, height: 32, borderRadius: "50%", background: COLORS.bg4, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600, color: COLORS.green, fontFamily: "monospace" }}>Y</div>
        </div>
      </div>

      <div style={{ display: "flex" }}>
        {/* SIDEBAR */}
        <div style={{ width: 220, borderRight: `1px solid ${COLORS.border}`, padding: "20px 12px", background: COLORS.bg2, minHeight: "calc(100vh - 55px)", flexShrink: 0 }}>
          {tabs.map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              display: "block", width: "100%", textAlign: "left", padding: "10px 14px", borderRadius: 8, border: "none",
              background: tab === t ? COLORS.bg4 : "transparent", color: tab === t ? COLORS.text : COLORS.text3,
              fontFamily: "'DM Sans', sans-serif", fontSize: 13, fontWeight: 500, cursor: "pointer", marginBottom: 4,
              transition: "all 0.15s"
            }}>
              {t === "overview" && "📊 "}{t === "agents" && "🤖 "}{t === "incidents" && "🚨 "}{t === "budgets" && "💰 "}
              {t.charAt(0).toUpperCase() + t.slice(1)}
              {t === "incidents" && <span style={{ float: "right", background: COLORS.red, color: "#fff", fontSize: 10, padding: "1px 6px", borderRadius: 10, fontFamily: "monospace" }}>5</span>}
            </button>
          ))}
          <div style={{ borderTop: `1px solid ${COLORS.border}`, margin: "16px 0", paddingTop: 16 }}>
            <div style={{ padding: "0 14px", fontSize: 10, color: COLORS.text3, textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 10, fontFamily: "monospace" }}>Quick Stats</div>
            <div style={{ padding: "0 14px" }}>
              <div style={{ fontSize: 11, color: COLORS.text3, marginBottom: 2 }}>Today's spend</div>
              <div style={{ fontSize: 18, fontWeight: 700, fontFamily: "monospace", color: COLORS.text }}>${liveSpend.toFixed(2)}</div>
              <MiniBar value={liveSpend} max={totalBudget} color={liveSpend > totalBudget * 0.8 ? COLORS.amber : COLORS.green} />
              <div style={{ fontSize: 10, color: COLORS.text3, marginTop: 4, fontFamily: "monospace" }}>${totalBudget} daily limit</div>
            </div>
          </div>
        </div>

        {/* MAIN CONTENT */}
        <div style={{ flex: 1, padding: 24, overflowY: "auto", maxHeight: "calc(100vh - 55px)" }}>
          {tab === "overview" && (
            <div>
              <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4, letterSpacing: "-0.02em" }}>Dashboard Overview</h2>
              <p style={{ color: COLORS.text3, fontSize: 13, marginBottom: 24 }}>Last 7 days · All teams</p>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 24 }}>
                <MetricCard label="Total Spend" value={`$${totalSpent.toFixed(0)}`} change="23% vs last week" changeDir="down" />
                <MetricCard label="Agent Runs" value="26,950" change="8% increase" changeDir="up" />
                <MetricCard label="Kill Switches" value="12" change="$8,340 saved" changeDir="down" />
                <MetricCard label="Avg Cost/Run" value="$0.018" change="31% reduction" changeDir="down" />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12, marginBottom: 24 }}>
                <Card>
                  <div style={{ fontSize: 11, color: COLORS.text3, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>Daily Spend Trend</div>
                  <SparkChart data={dailySpend} height={100} color={COLORS.green} />
                  <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                    <span style={{ fontSize: 10, color: COLORS.text3, fontFamily: "monospace" }}>Feb 11</span>
                    <span style={{ fontSize: 10, color: COLORS.text3, fontFamily: "monospace" }}>Mar 11</span>
                  </div>
                </Card>
                <Card>
                  <div style={{ fontSize: 11, color: COLORS.text3, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>Spend by Model</div>
                  {[
                    { name: "gpt-4o", pct: 42, color: COLORS.blue },
                    { name: "claude-sonnet", pct: 28, color: COLORS.green },
                    { name: "gpt-4o-mini", pct: 18, color: COLORS.amber },
                    { name: "claude-haiku", pct: 8, color: COLORS.text3 },
                    { name: "claude-opus", pct: 4, color: COLORS.red },
                  ].map(m => (
                    <div key={m.name} style={{ marginBottom: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
                        <span style={{ fontFamily: "monospace", color: COLORS.text2 }}>{m.name}</span>
                        <span style={{ fontFamily: "monospace", color: m.color }}>{m.pct}%</span>
                      </div>
                      <MiniBar value={m.pct} max={100} color={m.color} />
                    </div>
                  ))}
                </Card>
              </div>

              <Card>
                <div style={{ fontSize: 11, color: COLORS.text3, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>Recent Incidents</div>
                {incidents.slice(0, 3).map((inc, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 0", borderBottom: i < 2 ? `1px solid ${COLORS.border}` : "none" }}>
                    <SeverityDot severity={inc.severity} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>{inc.type} <span style={{ color: COLORS.text3, fontWeight: 400, fontFamily: "monospace" }}>· {inc.agent}</span></span>
                        <span style={{ fontSize: 10, color: COLORS.text3, fontFamily: "monospace" }}>{inc.time}</span>
                      </div>
                      <div style={{ fontSize: 12, color: COLORS.text2, marginTop: 2 }}>{inc.detail}</div>
                    </div>
                  </div>
                ))}
              </Card>
            </div>
          )}

          {tab === "agents" && (
            <div>
              <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4, letterSpacing: "-0.02em" }}>Active Agents</h2>
              <p style={{ color: COLORS.text3, fontSize: 13, marginBottom: 24 }}>{agents.length} agents tracked · {agents.filter(a => a.status === "running").length} running</p>
              <Card style={{ padding: 0, overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${COLORS.border}`, background: COLORS.bg3 }}>
                      {["Agent", "Status", "Model", "Spend Today", "Runs", "Avg $/Run", "Trend"].map(h => (
                        <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontSize: 10, color: COLORS.text3, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 600 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {agents.map(a => (
                      <tr key={a.id} style={{ borderBottom: `1px solid ${COLORS.border}`, transition: "background 0.15s", cursor: "pointer" }}
                        onMouseEnter={e => e.currentTarget.style.background = COLORS.bg3}
                        onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", fontWeight: 600, fontSize: 13 }}>{a.name}</td>
                        <td style={{ padding: "12px 16px" }}><StatusBadge status={a.status} /></td>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", color: COLORS.text2, fontSize: 12 }}>{a.model}</td>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", fontWeight: 600 }}>${a.spend.toFixed(2)}</td>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", color: COLORS.text2 }}>{a.runs.toLocaleString()}</td>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", color: COLORS.text2 }}>${a.avgCost.toFixed(4)}</td>
                        <td style={{ padding: "12px 16px" }}>
                          <span style={{ fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: a.trend > 100 ? COLORS.red : a.trend > 20 ? COLORS.amber : a.trend < 0 ? COLORS.green : COLORS.text2 }}>
                            {a.trend > 0 ? "↑" : "↓"} {Math.abs(a.trend)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>
          )}

          {tab === "incidents" && (
            <div>
              <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4, letterSpacing: "-0.02em" }}>Incidents</h2>
              <p style={{ color: COLORS.text3, fontSize: 13, marginBottom: 24 }}>Automated detections, kills, and alerts</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {incidents.map((inc, i) => (
                  <Card key={i} style={{
                    borderLeft: `3px solid ${{ critical: COLORS.red, warning: COLORS.amber, info: COLORS.blue, success: COLORS.green }[inc.severity]}`,
                    borderRadius: "0 12px 12px 0"
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <SeverityDot severity={inc.severity} />
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>
                            {inc.type}
                            <span style={{ fontFamily: "monospace", color: COLORS.text3, fontWeight: 400, marginLeft: 8, fontSize: 12 }}>{inc.agent}</span>
                          </div>
                          <div style={{ fontSize: 13, color: COLORS.text2, marginTop: 4, lineHeight: 1.5 }}>{inc.detail}</div>
                        </div>
                      </div>
                      <span style={{ fontSize: 11, color: COLORS.text3, fontFamily: "monospace", whiteSpace: "nowrap", marginLeft: 16 }}>{inc.time}</span>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {tab === "budgets" && (
            <div>
              <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4, letterSpacing: "-0.02em" }}>Budget Management</h2>
              <p style={{ color: COLORS.text3, fontSize: 13, marginBottom: 24 }}>Set and enforce spending limits across teams and agents</p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {[
                  { name: "Engineering", budget: 500, spent: 340, agents: 12 },
                  { name: "Customer Support AI", budget: 200, spent: 187, agents: 4 },
                  { name: "Data Pipeline", budget: 300, spent: 89, agents: 6 },
                  { name: "Marketing Automation", budget: 150, spent: 42, agents: 3 },
                ].map(team => {
                  const pct = (team.spent / team.budget) * 100;
                  const color = pct > 90 ? COLORS.red : pct > 70 ? COLORS.amber : COLORS.green;
                  return (
                    <Card key={team.name}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 14 }}>{team.name}</div>
                          <div style={{ fontSize: 11, color: COLORS.text3, fontFamily: "monospace" }}>{team.agents} agents</div>
                        </div>
                        <span style={{ fontSize: 11, fontFamily: "monospace", padding: "3px 8px", borderRadius: 4, background: color === COLORS.red ? "rgba(255,77,106,0.12)" : "transparent", color }}>
                          {pct.toFixed(0)}% used
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                        <span style={{ fontFamily: "monospace", color: COLORS.text2 }}>${team.spent}</span>
                        <span style={{ fontFamily: "monospace", color: COLORS.text3 }}>${team.budget}/day</span>
                      </div>
                      <MiniBar value={team.spent} max={team.budget} color={color} />
                      <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
                        <button style={{ padding: "5px 12px", fontSize: 11, borderRadius: 5, border: `1px solid ${COLORS.border}`, background: "transparent", color: COLORS.text2, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>Edit Limit</button>
                        <button style={{ padding: "5px 12px", fontSize: 11, borderRadius: 5, border: `1px solid ${COLORS.border}`, background: "transparent", color: COLORS.text2, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>View Agents</button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
