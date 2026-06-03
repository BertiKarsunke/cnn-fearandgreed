# CNN Fear & Greed Telegram Worker

Cloudflare Worker that checks the CNN Fear & Greed Index on a weekday schedule and sends a Telegram alert only when the index changes by at least 5 points from the last stored value.

## Features

- Fetches the CNN Fear & Greed Index from CNN's dataviz API.
- Stores the latest index score in Cloudflare Workers KV.
- Compares each new score with the previously stored score.
- Sends a Telegram message only when the score moves by `+5` or `-5` points or more.
- Runs from a Cloudflare Cron Trigger: `0 */6 * * 1-5`.
- Provides a read-only status endpoint and a token-protected manual run endpoint.

## Requirements

- Node.js
- npm
- Cloudflare account
- Wrangler authentication
- Telegram bot token
- Telegram chat ID
- Manual run token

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

Store a manual run token as a Cloudflare secret:

```bash
npx wrangler secret put MANUAL_RUN_TOKEN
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

## Endpoints

Read current health and the last stored KV value:

```bash
curl https://YOUR_WORKER_URL/
```

Run the comparison manually:

```bash
curl -X POST https://YOUR_WORKER_URL/run \
  -H "Authorization: Bearer YOUR_MANUAL_RUN_TOKEN"
```

Preview a manual run without sending Telegram or updating KV:

```bash
curl -X POST "https://YOUR_WORKER_URL/run?dryRun=true" \
  -H "Authorization: Bearer YOUR_MANUAL_RUN_TOKEN"
```

The manual token can also be passed as a query string:

```bash
curl -X POST "https://YOUR_WORKER_URL/run?token=YOUR_MANUAL_RUN_TOKEN"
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

The manual run endpoint returns a result like:

```json
{
  "ok": true,
  "formattedDate": "2026-06-03",
  "currentScore": 42.1,
  "currentRating": "fear",
  "previousScore": 36.8,
  "previousDate": "2026-06-02",
  "difference": 5.3,
  "notified": true,
  "dryRun": false,
  "source": "manual"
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
- 읽기 전용 상태 endpoint와 토큰으로 보호되는 수동 실행 endpoint를 제공합니다.

## 필요 조건

- Node.js
- npm
- Cloudflare 계정
- Wrangler 로그인
- Telegram 봇 토큰
- Telegram chat ID
- 수동 실행 토큰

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

수동 실행 토큰도 Cloudflare secret으로 저장합니다:

```bash
npx wrangler secret put MANUAL_RUN_TOKEN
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

## Endpoint

현재 health와 마지막 KV 저장값을 조회합니다:

```bash
curl https://YOUR_WORKER_URL/
```

수동으로 비교를 실행합니다:

```bash
curl -X POST https://YOUR_WORKER_URL/run \
  -H "Authorization: Bearer YOUR_MANUAL_RUN_TOKEN"
```

Telegram 전송과 KV 저장 없이 미리 확인합니다:

```bash
curl -X POST "https://YOUR_WORKER_URL/run?dryRun=true" \
  -H "Authorization: Bearer YOUR_MANUAL_RUN_TOKEN"
```

수동 실행 토큰은 query string으로도 전달할 수 있습니다:

```bash
curl -X POST "https://YOUR_WORKER_URL/run?token=YOUR_MANUAL_RUN_TOKEN"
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

수동 실행 endpoint는 다음과 같은 JSON을 반환합니다:

```json
{
  "ok": true,
  "formattedDate": "2026-06-03",
  "currentScore": 42.1,
  "currentRating": "fear",
  "previousScore": 36.8,
  "previousDate": "2026-06-02",
  "difference": 5.3,
  "notified": true,
  "dryRun": false,
  "source": "manual"
}
```

## 스케줄

현재 cron 설정:

```cron
0 */6 * * 1-5
```

UTC 기준 월요일부터 금요일까지 6시간마다 실행됩니다.
