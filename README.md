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

---

# CNN Fear & Greed Telegram Worker 한국어 안내

CNN Fear & Greed Index를 평일 스케줄로 확인하고, 직전에 저장된 수치와 비교해 5포인트 이상 변동이 있을 때만 Telegram 알림을 보내는 Cloudflare Worker입니다.

## 주요 기능

- CNN dataviz API에서 Fear & Greed Index를 조회합니다.
- 최신 index 수치를 Cloudflare Workers KV에 저장합니다.
- 새로 조회한 수치와 이전 저장 수치를 비교합니다.
- 변동폭이 `+5` 또는 `-5` 이상일 때만 Telegram 메시지를 보냅니다.
- Cloudflare Cron Trigger `0 */6 * * 1-5`로 실행됩니다.
- 수동 실행용 `fetch` endpoint가 있으며 비교 결과를 JSON으로 반환합니다.

## 필요 조건

- Node.js
- npm
- Cloudflare 계정
- Wrangler 로그인
- Telegram 봇 토큰
- Telegram chat ID

## 설정

의존성을 설치합니다:

```bash
npm install
```

Cloudflare에 로그인합니다:

```bash
npx wrangler login
```

KV namespace를 생성합니다:

```bash
npx wrangler kv namespace create FEAR_AND_GREED_KV
```

출력된 namespace `id`를 `wrangler.jsonc`에 넣습니다:

```jsonc
"kv_namespaces": [
  {
    "binding": "FEAR_AND_GREED_KV",
    "id": "YOUR_KV_NAMESPACE_ID"
  }
]
```

Telegram 봇 토큰은 Cloudflare secret으로 저장합니다:

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
```

Telegram chat ID는 `wrangler.jsonc`에 설정합니다:

```jsonc
"vars": {
  "CHAT_ID": "YOUR_TELEGRAM_CHAT_ID"
}
```

바인딩을 바꾼 뒤 Worker 타입을 다시 생성합니다:

```bash
npm run cf-typegen
```

## 개발

로컬 개발 서버를 실행합니다:

```bash
npm run dev
```

TypeScript 검사를 실행합니다:

```bash
npx tsc --noEmit
```

실제 배포 없이 배포 번들을 확인합니다:

```bash
npx wrangler deploy --dry-run
```

## 배포

Cloudflare에 배포합니다:

```bash
npm run deploy
```

## 알림 로직

Worker는 최신 CNN Fear & Greed 수치를 아래 KV key에 저장합니다:

```text
last-fear-and-greed-index
```

실행 순서:

1. 현재 index 수치를 조회합니다.
2. KV에서 이전 저장 수치를 읽습니다.
3. 이전 수치가 없으면 현재 수치만 저장하고 Telegram 알림은 보내지 않습니다.
4. 절대 변동폭이 `5` 이상이면 Telegram 알림을 보냅니다.
5. 현재 수치를 KV에 저장합니다.

수동 `fetch` endpoint는 다음과 같은 JSON을 반환합니다:

```json
{
  "formattedDate": "2026-06-03",
  "currentScore": 42.1,
  "previousScore": 36.8,
  "difference": 5.3,
  "notified": true
}
```

## 스케줄

현재 cron 설정:

```cron
0 */6 * * 1-5
```

UTC 기준 월요일부터 금요일까지 6시간마다 실행됩니다.
