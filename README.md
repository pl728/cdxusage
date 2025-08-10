# cdxusage

Usage analysis tool for OpenAI Codex CLI. Track your daily token usage, session counts, non‑cached cost, and message patterns from your local Codex data.

## Installation

### Option 1: Install from npm (when published)
```bash
npm install -g cdxusage
cdxusage
```

### Option 2: Local Development
```bash
# Clone and install dependencies
cd cdxusage
npm install

# Run via CLI (local)
./bin/cdxusage
# Or run directly
node index.js
```

### Option 3: Link for global testing
```bash
# In the cdxusage directory
npm link

# Now you can use cdxusage globally
cdxusage
```

## Usage

```bash
cdxusage              # Show daily usage report (default)
cdxusage daily        # Show daily usage report
cdxusage help         # Show help message
```

## Features

- 📊 **Daily Usage Reports**: Token usage, messages, sessions, and cost by date
- 🧮 **Real Tokens First**: Uses real `token_count` events from sessions when available
- 🗓️ **Per‑Event Dating**: Attributes usage to the day of each event (spanning sessions handled)
- 💬 **Message Analytics**: Track total messages sent to Codex
- 💵 **Cost (Non‑cached)**: Computes daily cost with GPT‑5 rates (input $1.25/M, output $10/M)
- 🎯 **Estimation Fallback**: When real input tokens are missing, estimate input as ≈1 token per 4 chars

## Data Source

cdxusage reads from your local Codex CLI data:
- **history.jsonl**: `~/.codex/history.jsonl` (user inputs; used to estimate input tokens when real counts are unavailable)
- **sessions/**: `~/.codex/sessions/**/*.jsonl` (event logs; prefers real `token_count` usage when present)
- **Privacy**: All analysis is done locally; no data is sent anywhere

## Example Output

```
📊 Codex CLI Daily Usage Report

┌────────────┬──────────┬──────────┬──────────────┬───────────────┬──────────────┬────────────┐
│ Date       │ Sessions │ Messages │ Input Tokens │ Output Tokens │ Total Tokens │ Cost (USD) │
├────────────┼──────────┼──────────┼──────────────┼───────────────┼──────────────┼────────────┤
│ 2025-08-10 │ 15       │ 79       │ 14,079       │ 210,377       │ 224,456      │ $2.12      │
│ 2025-08-09 │ 12       │ 58       │ 3,900        │ 375,941       │ 379,841      │ $3.76      │
│ 2025-08-08 │ 12       │ 71       │ 21,652       │ 188,228       │ 209,880      │ $1.91      │
└────────────┴──────────┴──────────┴──────────────┴───────────────┴──────────────┴────────────┘
```

Notes
- We do not count tool/function outputs as model tokens.
- If real session usage is available, it is used; otherwise input tokens are estimated from text length.
- Cost reflects non‑cached pricing only (see below).

Pricing (non‑cached, GPT‑5)
- **Input**: $1.25 per 1M tokens
- **Output**: $10.00 per 1M tokens
- Daily cost = input_tokens*$1.25e‑6 + output_tokens*$10e‑6

Why your status line may differ
- The in‑chat status (e.g., “258k tokens used”) shows the current context buffer size for that chat, which can include older turns, system prompts, and tool messages.
- The daily table reports billed usage grouped by the timestamp of each usage event; it won’t equal the live context size.

## Roadmap

- [x] Use real session token counts when available
- [x] Attribute usage by per‑event date within a session
- [x] Daily non‑cached cost calculations
- [ ] Cached‑input pricing (requires `cached_input_tokens` in logs)
- [ ] Export to JSON/CSV
- [ ] Live monitoring
- [ ] Weekly/monthly aggregation

## Publishing to npm

To publish this package:

1. **Create npm account**: Sign up at [npmjs.com](https://npmjs.com)
2. **Login**: `npm login`
3. **Publish**: `npm publish`

The package name `cdxusage` should be available on npm.

## License

MIT
