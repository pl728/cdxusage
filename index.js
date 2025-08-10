const fs = require('fs');
const path = require('path');
const os = require('os');
const { glob } = require('glob');
const Table = require('cli-table3');

// Default Codex data directory
const DEFAULT_CODEX_PATH = path.join(os.homedir(), '.codex');

// Pricing (non-cached) for GPT-5 per token
const INPUT_PRICE_PER_TOKEN = 1.25 / 1_000_000; // $ per input token
const OUTPUT_PRICE_PER_TOKEN = 10 / 1_000_000;  // $ per output token

/**
 * Estimate tokens from text (rough approximation: 1 token ≈ 4 characters)
 */
function estimateTokens(text) {
  if (!text || typeof text !== 'string') return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Load and parse Codex history.jsonl file
 */
function loadCodexHistory(codexPath = DEFAULT_CODEX_PATH) {
  const historyPath = path.join(codexPath, 'history.jsonl');
  
  if (!fs.existsSync(historyPath)) {
    throw new Error(`Codex history file not found at: ${historyPath}`);
  }

  const content = fs.readFileSync(historyPath, 'utf8');
  const lines = content.trim().split('\n').filter(line => line.trim());
  
  const entries = [];
  for (const line of lines) {
    try {
      const entry = JSON.parse(line);
      entries.push(entry);
    } catch (error) {
      console.warn(`Skipping malformed line: ${line.substring(0, 50)}...`);
    }
  }
  
  return entries;
}

/**
 * Load detailed session data from session files
 * Returns an object keyed by date -> sessionId -> { inputTokens, outputTokens }
 * - Sums across multiple token_count events within a session
 * - Prefers real token_count data; does not count tool outputs
 */
async function loadSessionData(codexPath = DEFAULT_CODEX_PATH) {
  const sessionsPath = path.join(codexPath, 'sessions');
  
  if (!fs.existsSync(sessionsPath)) {
    console.warn('Sessions directory not found, output tokens will be unavailable');
    return {};
  }

  const sessionData = {};
  
  try {
    // Find all session files
    const sessionFiles = await glob('**/*.jsonl', { cwd: sessionsPath });
    
    for (const sessionFile of sessionFiles) {
      const filePath = path.join(sessionsPath, sessionFile);
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.trim().split('\n').filter(line => line.trim());
      
      let sessionId = null;
      let firstTimestamp = null; // for fallback date detection
      // Accumulators for real counts (sum across events)
      // We will aggregate per-date to handle sessions spanning multiple days
      const perDateReal = new Map(); // date -> { input, output }
      
      // Fallback accumulators (only used if no real usage events are found)
      const perDateEst = new Map(); // date -> { output }

      // Helper to pick a date string for an entry
      const getDateForEntry = (entryObj) => {
        if (entryObj && entryObj.timestamp) {
          const d = new Date(entryObj.timestamp);
          if (!Number.isNaN(d.valueOf())) return d.toISOString().split('T')[0];
        }
        if (firstTimestamp) return new Date(firstTimestamp).toISOString().split('T')[0];
        const m = filePath.match(/\d{4}-\d{2}-\d{2}/);
        if (m) return m[0];
        return null;
      };
      
      for (const line of lines) {
        try {
          const entry = JSON.parse(line);
          
          // Extract session ID from first entry
          if (!sessionId) {
            sessionId = entry.id || entry.session_id || entry.sessionId || null;
          }
          // Track earliest timestamp for date assignment
          if (entry.timestamp) {
            const ts = new Date(entry.timestamp);
            if (!Number.isNaN(ts.valueOf())) {
              if (!firstTimestamp || ts < firstTimestamp) firstTimestamp = ts;
            }
          }
          
          // Look for actual token count events (the real data!) in multiple possible shapes
          // Shape A: entry.type === 'token_count' and tokens on root or under entry.msg
          const tokenContainer =
            (entry && (entry.type === 'token_count') && entry) ||
            (entry && entry.msg && entry.msg.type === 'token_count' && entry.msg) ||
            null;
          if (tokenContainer && (tokenContainer.input_tokens != null || tokenContainer.output_tokens != null)) {
            const inputTokens = Number(tokenContainer.input_tokens) || 0;
            const modelOutput = Number(tokenContainer.output_tokens) || 0;
            const reasoning = Number(tokenContainer.reasoning_output_tokens) || 0;
            const dateKey = getDateForEntry(entry);
            if (dateKey) {
              const cur = perDateReal.get(dateKey) || { input: 0, output: 0 };
              cur.input += inputTokens;
              cur.output += (modelOutput + reasoning);
              perDateReal.set(dateKey, cur);
            }
          }
          
          // Fallback: estimate from content (only used if no real usage events found in the session)
          if (perDateReal.size === 0) {
            const dateKey = getDateForEntry(entry);
            if (!dateKey) continue;
            const ensureEst = () => {
              const cur = perDateEst.get(dateKey) || { output: 0 };
              perDateEst.set(dateKey, cur);
              return cur;
            };
            // Count output tokens from assistant messages
            if (entry.type === 'message' && entry.role === 'assistant' && entry.content) {
              for (const content of entry.content) {
                if (content.type === 'output_text' && content.text) {
                  const cur = ensureEst();
                  cur.output += estimateTokens(content.text);
                }
              }
            }
            
            // Count tokens from reasoning sections (model thinking)
            if (entry.type === 'reasoning') {
              if (entry.summary) {
                for (const summary of entry.summary) {
                  if (summary.type === 'summary_text' && summary.text) {
                    const cur = ensureEst();
                    cur.output += estimateTokens(summary.text);
                  }
                }
              }
              
              // Also count the encrypted content (this is likely the bulk of model thinking)
              if (entry.encrypted_content) {
                const cur = ensureEst();
                cur.output += estimateTokens(entry.encrypted_content);
              }
            }
            
            // IMPORTANT: Do not count tool outputs; they are not model tokens
            
            // Count tokens from function call arguments
            if (entry.type === 'function_call' && entry.arguments) {
              const cur = ensureEst();
              cur.output += estimateTokens(entry.arguments);
            }
          }
          
        } catch (error) {
          // Skip malformed lines
          continue;
        }
      }
      
      // Emit per-date aggregates for this session
      if (sessionId) {
        // If we have real data, use it per date
        if (perDateReal.size > 0) {
          for (const [dateKey, totals] of perDateReal.entries()) {
            if (!sessionData[dateKey]) sessionData[dateKey] = {};
            const prev = sessionData[dateKey][sessionId] || { inputTokens: 0, outputTokens: 0 };
            sessionData[dateKey][sessionId] = {
              inputTokens: prev.inputTokens + totals.input,
              outputTokens: prev.outputTokens + totals.output,
            };
          }
        } else {
          // No real data: fall back to estimated outputs per date; input stays 0
          for (const [dateKey, est] of perDateEst.entries()) {
            if (!sessionData[dateKey]) sessionData[dateKey] = {};
            const prev = sessionData[dateKey][sessionId] || { inputTokens: 0, outputTokens: 0 };
            sessionData[dateKey][sessionId] = {
              inputTokens: prev.inputTokens,
              outputTokens: prev.outputTokens + (est.output || 0),
            };
          }
        }
      }
    }
    
  } catch (error) {
    console.warn('Error loading session data:', error.message);
  }
  
  return sessionData;
}

/**
 * Group usage data by date and calculate daily token usage
 */
async function calculateDailyUsage(entries, sessionData = {}) {
  const dailyUsage = {};
  const estimatedInputByDate = {};

  // Pass 1: build sessions/messages per day and estimated user input tokens
  for (const entry of entries) {
    if (!entry.ts) continue;
    const date = new Date(entry.ts * 1000).toISOString().split('T')[0];

    if (!dailyUsage[date]) {
      dailyUsage[date] = {
        sessions: new Set(),
        inputTokens: 0,
        outputTokens: 0,
        messages: 0,
      };
      estimatedInputByDate[date] = 0;
    }

    if (entry.session_id) dailyUsage[date].sessions.add(entry.session_id);
    if (entry.text) estimatedInputByDate[date] += estimateTokens(entry.text);
    dailyUsage[date].messages += 1;
  }

  // Pass 2: integrate real session usage when available
  for (const date in dailyUsage) {
    const sessionsForDate = sessionData[date];
    if (sessionsForDate) {
      let sumInput = 0;
      let sumOutput = 0;
      for (const sessionId in sessionsForDate) {
        const s = sessionsForDate[sessionId];
        sumInput += s.inputTokens || 0;
        sumOutput += s.outputTokens || 0;
      }
      // Prefer real input tokens when available; otherwise fallback to estimate
      dailyUsage[date].inputTokens = sumInput > 0 ? sumInput : (estimatedInputByDate[date] || 0);
      dailyUsage[date].outputTokens = sumOutput;
    } else {
      // No session data -> keep estimated input and zero output
      dailyUsage[date].inputTokens = estimatedInputByDate[date] || 0;
    }

    // Compute cost with non-cached rates
    const inputCost = dailyUsage[date].inputTokens * INPUT_PRICE_PER_TOKEN;
    const outputCost = dailyUsage[date].outputTokens * OUTPUT_PRICE_PER_TOKEN;
    dailyUsage[date].costUSD = inputCost + outputCost;
  }

  // Convert sets to counts
  for (const date in dailyUsage) {
    dailyUsage[date].sessions = dailyUsage[date].sessions.size;
  }

  return dailyUsage;
}

/**
 * Create and display daily usage table
 */
function displayDailyTable(dailyUsage) {
  const table = new Table({
    head: ['Date', 'Sessions', 'Messages', 'Input Tokens', 'Output Tokens', 'Total Tokens', 'Cost (USD)'],
    style: {
      head: ['cyan'],
      border: ['grey']
    }
  });
  
  // Sort dates in descending order (most recent first)
  const sortedDates = Object.keys(dailyUsage).sort((a, b) => b.localeCompare(a));
  
  let totalSessions = 0;
  let totalMessages = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCostUSD = 0;
  
  for (const date of sortedDates) {
    const usage = dailyUsage[date];
    const totalTokensForDate = usage.inputTokens + usage.outputTokens;
    const costStr = `$${(usage.costUSD || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    
    table.push([
      date,
      usage.sessions.toString(),
      usage.messages.toString(),
      usage.inputTokens.toLocaleString(),
      usage.outputTokens.toLocaleString(),
      totalTokensForDate.toLocaleString(),
      costStr,
    ]);
    
    totalSessions += usage.sessions;
    totalMessages += usage.messages;
    totalInputTokens += usage.inputTokens;
    totalOutputTokens += usage.outputTokens;
    totalCostUSD += usage.costUSD || 0;
  }
  
  // Add totals row
  table.push([
    { colSpan: 7, content: '', hAlign: 'center' }
  ]);
  table.push([
    'TOTAL',
    totalSessions.toString(),
    totalMessages.toString(),
    totalInputTokens.toLocaleString(),
    totalOutputTokens.toLocaleString(),
    (totalInputTokens + totalOutputTokens).toLocaleString(),
    `$${totalCostUSD.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  ]);
  
  console.log('\n📊 Codex CLI Daily Usage Report\n');
  console.log(table.toString());
  console.log(`\n💡 Note: Uses real token counts when available; otherwise input tokens are estimated (≈1 token per 4 chars).`);
}

/**
 * Main function to analyze usage
 */
async function analyzeUsage() {
  try {
    console.log('🔍 Loading Codex usage data...');
    
    const entries = loadCodexHistory();
    console.log(`📝 Found ${entries.length} entries in history`);
    
    console.log('🔍 Loading session data for output tokens...');
    const sessionData = await loadSessionData();
    const sessionCount = Object.values(sessionData).reduce((acc, sessions) => acc + Object.keys(sessions).length, 0);
    console.log(`📁 Processed ${sessionCount} session files`);
    
    const dailyUsage = await calculateDailyUsage(entries, sessionData);
    displayDailyTable(dailyUsage);
    
  } catch (error) {
    console.error('❌ Error analyzing usage:', error.message);
    process.exit(1);
  }
}

module.exports = { analyzeUsage };

// Run if called directly
if (require.main === module) {
  analyzeUsage();
}
