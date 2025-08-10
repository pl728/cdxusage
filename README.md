# cdxusage

Usage analysis tool for OpenAI Codex CLI. Track your daily token usage, session counts, and message patterns from your local Codex history.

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

# Run directly
node index.js
# OR use the CLI
./bin/cdxusage
```

### Option 3: Link for local testing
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

- 📊 **Daily Usage Reports**: View token usage and message counts by date
- 📝 **Session Tracking**: Count unique Codex sessions per day
- 💬 **Message Analytics**: Track total messages sent to Codex
- 🎯 **Token Estimation**: Approximate input token usage (1 token ≈ 4 characters)

## Data Source

cdxusage reads from your local Codex CLI data:
- **Location**: `~/.codex/history.jsonl`
- **Format**: JSONL with session_id, timestamp, and user input text
- **Privacy**: All analysis is done locally, no data sent anywhere

## Example Output

```
📊 Codex CLI Daily Usage Report

┌────────────┬──────────┬──────────┬───────────────────┐
│ Date       │ Sessions │ Messages │ Est. Input Tokens │
├────────────┼──────────┼──────────┼───────────────────┤
│ 2025-08-10 │ 13       │ 68       │ 13,062            │
│ 2025-08-09 │ 12       │ 58       │ 3,900             │
│ 2025-08-08 │ 12       │ 71       │ 21,652            │
└────────────┴──────────┴──────────┴───────────────────┘
```

## Roadmap

- [ ] Model response token estimation
- [ ] Session-based reports 
- [ ] Cost calculations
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