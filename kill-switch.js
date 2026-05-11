/**
 * AgentLedger Kill Switch
 * 
 * Detects runaway AI agents and terminates them before they burn your budget.
 * 
 * Detection methods:
 * 1. Call rate — too many calls in a short window (loop detection)
 * 2. Token burn rate — abnormal token consumption speed
 * 3. Session duration — agent running too long without checkpoints
 * 4. Repetition — same prompt sent multiple times (infinite retry loop)
 */

class KillSwitch {
  constructor(config = {}) {
    this.config = {
      maxCallsPerMinute: config.maxCallsPerMinute || 30,       // Max LLM calls per agent per minute
      maxCallsPerSession: config.maxCallsPerSession || 200,     // Max total calls per session
      maxSessionDuration: config.maxSessionDuration || 30 * 60, // 30 min max session (seconds)
      maxTokensPerMinute: config.maxTokensPerMinute || 500000,  // Token burn rate limit
      cooldownSeconds: config.cooldownSeconds || 300,            // 5 min cooldown after kill
      ...config,
    };

    this.killedAgents = new Map();   // agentId -> { killedAt, reason, stats }
    this.callHistory = new Map();    // agentId -> [{ timestamp, tokens }]
    this.incidents = [];             // Log of all incidents
    this.promptHashes = new Map();   // agentId -> Map<hash, count>
  }

  /**
   * Check if an agent should be killed
   * @param {string} agentId - The agent identifier
   * @param {Map} sessions - Active session data
   * @returns {{ killed: boolean, reason?: string, stats?: object }}
   */
  check(agentId, sessions) {
    // Check if already killed and in cooldown
    const killed = this.killedAgents.get(agentId);
    if (killed) {
      const elapsed = (Date.now() - killed.killedAt) / 1000;
      if (elapsed < this.config.cooldownSeconds) {
        return {
          killed: true,
          reason: `Agent in cooldown (${Math.ceil(this.config.cooldownSeconds - elapsed)}s remaining). Original reason: ${killed.reason}`,
          stats: killed.stats,
        };
      }
      // Cooldown expired, remove kill
      this.killedAgents.delete(agentId);
    }

    const session = sessions.get(agentId);
    if (!session) return { killed: false };

    // ── Check 1: Call rate (loops) ──
    const callsPerMin = this._getCallRate(agentId);
    if (callsPerMin > this.config.maxCallsPerMinute) {
      return this._kill(agentId, "loop_detected", {
        callsPerMinute: callsPerMin,
        threshold: this.config.maxCallsPerMinute,
        sessionCalls: session.calls,
      });
    }

    // ── Check 2: Total session calls ──
    if (session.calls > this.config.maxCallsPerSession) {
      return this._kill(agentId, "session_limit_exceeded", {
        totalCalls: session.calls,
        threshold: this.config.maxCallsPerSession,
      });
    }

    // ── Check 3: Session duration ──
    const sessionDuration = (Date.now() - session.startTime) / 1000;
    if (sessionDuration > this.config.maxSessionDuration) {
      return this._kill(agentId, "session_timeout", {
        durationSeconds: Math.round(sessionDuration),
        threshold: this.config.maxSessionDuration,
        totalCalls: session.calls,
      });
    }

    // ── Check 4: Token burn rate ──
    const tokenRate = this._getTokenRate(agentId);
    if (tokenRate > this.config.maxTokensPerMinute) {
      return this._kill(agentId, "token_burn_rate_exceeded", {
        tokensPerMinute: tokenRate,
        threshold: this.config.maxTokensPerMinute,
      });
    }

    return { killed: false };
  }

  /**
   * Record a call for rate tracking
   */
  recordCall(agentId, tokens = 0, promptHash = null) {
    // Call history
    const history = this.callHistory.get(agentId) || [];
    history.push({ timestamp: Date.now(), tokens });
    // Keep only last 5 minutes of history
    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    const filtered = history.filter(h => h.timestamp > fiveMinAgo);
    this.callHistory.set(agentId, filtered);

    // Prompt repetition tracking
    if (promptHash) {
      const hashes = this.promptHashes.get(agentId) || new Map();
      const count = (hashes.get(promptHash) || 0) + 1;
      hashes.set(promptHash, count);
      this.promptHashes.set(agentId, hashes);

      // If same prompt sent 10+ times, likely a retry loop
      if (count >= 10) {
        return this._kill(agentId, "repetitive_prompt_detected", {
          promptHash,
          repetitions: count,
        });
      }
    }

    return { killed: false };
  }

  /**
   * Get calls per minute for an agent
   */
  _getCallRate(agentId) {
    const history = this.callHistory.get(agentId) || [];
    const oneMinAgo = Date.now() - 60 * 1000;
    return history.filter(h => h.timestamp > oneMinAgo).length;
  }

  /**
   * Get token consumption rate per minute
   */
  _getTokenRate(agentId) {
    const history = this.callHistory.get(agentId) || [];
    const oneMinAgo = Date.now() - 60 * 1000;
    const recentCalls = history.filter(h => h.timestamp > oneMinAgo);
    return recentCalls.reduce((sum, h) => sum + (h.tokens || 0), 0);
  }

  /**
   * Execute a kill
   */
  _kill(agentId, reason, stats) {
    const incident = {
      agentId,
      reason,
      stats,
      killedAt: Date.now(),
      timestamp: new Date().toISOString(),
    };

    this.killedAgents.set(agentId, incident);
    this.incidents.push(incident);

    console.error(`[AgentLedger] 🚨 KILL SWITCH ACTIVATED — Agent: ${agentId}, Reason: ${reason}`, stats);

    return { killed: true, reason, stats };
  }

  /**
   * Get all incidents
   */
  getIncidents() {
    return this.incidents.slice(-100); // Last 100 incidents
  }

  /**
   * Manually release an agent from kill status
   */
  release(agentId) {
    this.killedAgents.delete(agentId);
    this.callHistory.delete(agentId);
    this.promptHashes.delete(agentId);
    return { released: true, agentId };
  }

  /**
   * Reset all tracking (daily reset)
   */
  reset() {
    this.killedAgents.clear();
    this.callHistory.clear();
    this.promptHashes.clear();
    // Keep incidents for historical record
  }

  /**
   * Get current status of all tracked agents
   */
  getStatus() {
    const status = {};
    for (const [agentId, data] of this.killedAgents) {
      status[agentId] = { killed: true, reason: data.reason, killedAt: data.timestamp };
    }
    for (const [agentId] of this.callHistory) {
      if (!status[agentId]) {
        status[agentId] = {
          killed: false,
          callRate: this._getCallRate(agentId),
          tokenRate: this._getTokenRate(agentId),
        };
      }
    }
    return status;
  }
}

module.exports = { KillSwitch };
