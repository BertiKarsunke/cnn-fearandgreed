# CNN Fear & Greed Telegram Worker

Cloudflare Worker that checks the CNN Fear & Greed Index on a weekday schedule and sends a Telegram alert only when the index changes by at least 5 points from the last stored value.

## Features

- Fetches the CNN Fear & Greed Index from CNN's dataviz API.
- Stores the latest index score in Cloudflare Workers KV.
- Compares each new score with the previously stored score.
- Sends a Telegram message only when the score moves by `+5` or `-5` points or more.
- Runs from a Cloudflare Cron Trigger: `0 */6 * * 1-5`.
- Provides a `fetch` endpoint for manual runs and returns JSON with the comparison result.

## Requirements

- Node.js
- npm
- Cloudflare account
- Wrangler authentication
- Telegram bot token
- Telegram chat ID

## Setup

Install dependencies:

```bash
npm install
```

Log in to Cloudflare:

```bash
npx wrangler login
```

Create the KV namespace:

```bash
npx wrangler kv namespace create FEAR_AND_GREED_KV
```

Copy the generated namespace `id` into `wrangler.jsonc`:

```jsonc
"kv_namespaces": [
  {
    "binding": "FEAR_AND_GREED_KV",
    "id": "YOUR_KV_NAMESPACE_ID"
  }
]
```

Store the Telegram bot token as a Cloudflare secret:

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
```

Set the Telegram chat ID in `wrangler.jsonc`:

```jsonc
"vars": {
  "CHAT_ID": "YOUR_TELEGRAM_CHAT_ID"
}
```

Regenerate Worker types after changing bindings:

```bash
npm run cf-typegen
```

## Development

Run locally:

```bash
npm run dev
```

Run TypeScript validation:

```bash
npx tsc --noEmit
```

Check the deployment bundle without publishing:

```bash
npx wrangler deploy --dry-run
```

## Deployment

Deploy to Cloudflare:

```bash
npm run deploy
```

## Alert Logic

The Worker stores the latest CNN Fear & Greed score under this KV key:

```text
last-fear-and-greed-index
```

On each run:

1. Fetch the current index score.
2. Read the previous stored score from KV.
3. If no previous score exists, store the current score and skip Telegram.
4. If the absolute difference is at least `5`, send a Telegram alert.
5. Store the current score in KV.

The manual `fetch` endpoint returns a result like:

```json
{
  "formattedDate": "2026-06-03",
  "currentScore": 42.1,
  "previousScore": 36.8,
  "difference": 5.3,
  "notified": true
}
```

## Configuration

Current cron schedule:

```cron
0 */6 * * 1-5
```

This runs every 6 hours from Monday through Friday in UTC.
