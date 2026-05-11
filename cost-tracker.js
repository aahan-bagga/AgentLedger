/**
 * AgentLedger Cost Tracker
 * 
 * Calculates the dollar cost of each LLM API call based on model and token counts.
 * Pricing is per 1M tokens (input/output) — update these as providers change pricing.
 */

// Pricing per 1M tokens: [input_cost, output_cost]
const MODEL_PRICING = {
  // OpenAI
  "gpt-4o":             [2.50, 10.00],
  "gpt-4o-2024-11-20":  [2.50, 10.00],
  "gpt-4o-mini":        [0.15, 0.60],
  "gpt-4-turbo":        [10.00, 30.00],
  "gpt-4":              [30.00, 60.00],
  "gpt-3.5-turbo":      [0.50, 1.50],
  "o1":                 [15.00, 60.00],
  "o1-mini":            [3.00, 12.00],
  "o3":                 [15.00, 60.00],
  "o3-mini":            [1.10, 4.40],

  // Anthropic
  "claude-opus-4":       [15.00, 75.00],
  "claude-sonnet-4":     [3.00, 15.00],
  "claude-haiku-4":      [0.25, 1.25],
  "claude-3-5-sonnet":  [3.00, 15.00],
  "claude-3-5-haiku":   [0.80, 4.00],
  "claude-3-opus":      [15.00, 75.00],
  "claude-3-sonnet":    [3.00, 15.00],
  "claude-3-haiku":     [0.25, 1.25],

  // Google
  "gemini-2.0-flash":   [0.10, 0.40],
  "gemini-1.5-pro":     [1.25, 5.00],
  "gemini-1.5-flash":   [0.075, 0.30],

  // Mistral
  "mistral-large":      [2.00, 6.00],
  "mistral-medium":     [2.70, 8.10],
  "mistral-small":      [0.20, 0.60],
  "codestral":          [0.30, 0.90],

  // Meta (via providers)
  "llama-3.1-405b":     [3.00, 3.00],
  "llama-3.1-70b":      [0.70, 0.70],
  "llama-3.1-8b":       [0.10, 0.10],
};

// Default fallback pricing (conservative estimate)
const DEFAULT_PRICING = [5.00, 15.00];

class CostTracker {
  constructor() {
    this.totalCost = 0;
    this.costByModel = new Map();
    this.costByAgent = new Map();
    this.costByTeam = new Map();
    this.history = []; // Recent cost entries
  }

  /**
   * Calculate the cost of a single API call
   * @param {string} model - The model name
   * @param {number} inputTokens - Number of prompt/input tokens
   * @param {number} outputTokens - Number of completion/output tokens
   * @returns {number} Cost in USD
   */
  calculate(model, inputTokens, outputTokens) {
    const pricing = this._findPricing(model);
    const inputCost = (inputTokens / 1_000_000) * pricing[0];
    const outputCost = (outputTokens / 1_000_000) * pricing[1];
    const totalCost = inputCost + outputCost;

    this.totalCost += totalCost;

    // Track by model
    const modelCost = this.costByModel.get(model) || 0;
    this.costByModel.set(model, modelCost + totalCost);

    return totalCost;
  }

  /**
   * Find pricing for a model, with fuzzy matching
   */
  _findPricing(model) {
    if (!model) return DEFAULT_PRICING;

    // Exact match
    if (MODEL_PRICING[model]) return MODEL_PRICING[model];

    // Fuzzy match: try to find a partial match
    const modelLower = model.toLowerCase();
    for (const [key, pricing] of Object.entries(MODEL_PRICING)) {
      if (modelLower.includes(key) || key.includes(modelLower)) {
        return pricing;
      }
    }

    // Check for common patterns
    if (modelLower.includes("gpt-4o-mini")) return MODEL_PRICING["gpt-4o-mini"];
    if (modelLower.includes("gpt-4o")) return MODEL_PRICING["gpt-4o"];
    if (modelLower.includes("gpt-4")) return MODEL_PRICING["gpt-4"];
    if (modelLower.includes("claude") && modelLower.includes("opus")) return MODEL_PRICING["claude-3-opus"];
    if (modelLower.includes("claude") && modelLower.includes("sonnet")) return MODEL_PRICING["claude-3-sonnet"];
    if (modelLower.includes("claude") && modelLower.includes("haiku")) return MODEL_PRICING["claude-3-haiku"];
    if (modelLower.includes("gemini") && modelLower.includes("pro")) return MODEL_PRICING["gemini-1.5-pro"];
    if (modelLower.includes("gemini") && modelLower.includes("flash")) return MODEL_PRICING["gemini-1.5-flash"];

    console.warn(`[AgentLedger] Unknown model "${model}", using default pricing`);
    return DEFAULT_PRICING;
  }

  /**
   * Get cost breakdown by model
   */
  getModelBreakdown() {
    const breakdown = [];
    for (const [model, cost] of this.costByModel) {
      breakdown.push({ model, cost, percentage: (cost / this.totalCost) * 100 });
    }
    return breakdown.sort((a, b) => b.cost - a.cost);
  }

  /**
   * Estimate monthly cost based on current daily run rate
   */
  estimateMonthly(dailyCost) {
    return dailyCost * 30;
  }

  /**
   * Smart routing suggestion: which calls could use a cheaper model?
   */
  suggestRouting(model, inputTokens) {
    // If using an expensive model with few input tokens, suggest cheaper alternative
    const pricing = this._findPricing(model);
    if (pricing[0] >= 10.00 && inputTokens < 500) {
      return { suggest: true, alternative: "gpt-4o-mini", reason: "Short input, expensive model — could save 95%+" };
    }
    if (pricing[0] >= 2.50 && inputTokens < 200) {
      return { suggest: true, alternative: "gpt-4o-mini", reason: "Very short input — mini model likely sufficient" };
    }
    return { suggest: false };
  }
}

module.exports = { CostTracker, MODEL_PRICING };
