# CNN Fear & Greed Telegram Worker

Cloudflare Worker that checks the CNN Fear & Greed Index hourly on weekdays and sends a Telegram alert when the score changes by at least 5 points or the rating changes from the last alert value.

## Features

- Fetches the CNN Fear & Greed Index from CNN's dataviz API.
- Stores the index score and rating in Cloudflare Workers KV on the first run and after each successful alert.
- Compares each new score and rating with the last alert value (or the initial baseline before the first alert).
- Sends a Telegram message when the score moves by `+5` or `-5` points or more, or the rating changes.
- Checks the KOSPI200 night futures price every 30 minutes during sessions starting Monday through Friday (18:00–06:00 KST), and sends a Telegram alert when it moves by `0.5%` or more from the last stored price of the same session.
- Uses separate Cloudflare Cron Triggers: `0 * * * MON-FRI` for CNN only and `*/30 9-20 * * MON-FRI` for night futures only.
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

The Worker stores the CNN Fear & Greed score and rating from the last successful alert (or the initial baseline before the first alert) under this KV key:

```text
last-fear-and-greed-index
```

On each run:

1. Fetch the current index score and rating.
2. Read the last alert value from KV.
3. If no stored value exists, store the current value as the initial baseline and skip Telegram.
4. If the absolute score difference is at least `5` or the rating changes, send a Telegram alert. Ratings are compared after trimming whitespace and ignoring case; an empty or `unknown` previous rating does not trigger a rating-change alert.
5. Update the KV baseline only after Telegram sends successfully. Leave it unchanged when no alert is sent or sending fails, so smaller score changes can accumulate. Dry runs never send or write to KV.

### KOSPI200 night futures

The dedicated night futures cron checks the KOSPI200 night futures price from the nightkospi.com quote API every 30 minutes from 18:00 to 05:30 KST for sessions starting Monday through Friday. The hourly CNN cron does not check futures; manual runs still check both. The latest price is stored under this KV key:

```text
last-kospi-night-futures
```

1. Outside the night session window, the futures check is skipped.
2. The first check of a session only stores the current price as the baseline.
3. On later checks in the same session, a Telegram alert is sent when the price moves by `0.5%` or more from the last stored price.
4. The current price is stored in KV after every check.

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
  "source": "manual",
  "kospiNightFutures": {
    "sessionDate": "2026-06-03",
    "formattedDate": "2026-06-04",
    "currentPrice": 858.9,
    "changePercent": -0.01,
    "previousPrice": 853.75,
    "previousDate": "2026-06-03",
    "difference": 5.15,
    "differencePercent": 0.6,
    "notified": true,
    "skipped": false,
    "dryRun": false,
    "source": "manual"
  }
}
```

## Configuration

Current cron schedules (UTC):

```cron
0 * * * MON-FRI
*/30 9-20 * * MON-FRI
```

The first cron checks CNN only at the top of every hour from Monday through Friday in UTC, corresponding to Monday 09:00 through Saturday 08:00 KST. The second checks night futures only every 30 minutes from 09:00 to 20:30 UTC, corresponding to 18:00 KST on Monday through Friday through 05:30 KST the next morning (including Saturday morning).

Cloudflare uses `1` for Sunday in numeric weekdays; `MON-FRI` makes the intended weekdays explicit.

---

# CNN Fear & Greed Telegram Worker 한국어 안내

CNN Fear & Greed Index를 평일 매시간 확인하고, 마지막 알림 시점과 비교해 점수가 5포인트 이상 변동하거나 rating이 바뀌면 Telegram 알림을 보내는 Cloudflare Worker입니다.

## 주요 기능

- CNN dataviz API에서 Fear & Greed Index를 조회합니다.
- 최초 조회와 알림 전송 성공 후에만 index 점수와 rating을 Cloudflare Workers KV에 저장합니다.
- 새로 조회한 점수와 rating을 마지막 알림 시점 값과 비교합니다(첫 알림 전에는 최초 저장값 기준).
- 점수 변동폭이 `+5` 또는 `-5` 이상이거나 rating이 바뀌면 Telegram 메시지를 보냅니다.
- 월~금 시작하는 KRX 야간 세션(18:00–06:00 KST)에 코스피200 야간선물 가격을 30분마다 확인해, 같은 세션의 이전 저장가 대비 `0.5%` 이상 변동하면 Telegram 알림을 보냅니다.
- Cloudflare Cron Trigger를 CNN 전용 `0 * * * MON-FRI`와 야간선물 전용 `*/30 9-20 * * MON-FRI`로 나누어 실행합니다.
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

Worker는 마지막 알림 전송에 성공한 CNN Fear & Greed 점수와 rating을 아래 KV key에 저장합니다(첫 알림 전에는 최초 저장값이 기준):

```text
last-fear-and-greed-index
```

실행 순서:

1. 현재 index 점수와 rating을 조회합니다.
2. KV에서 마지막 알림 시점 값을 읽습니다.
3. 저장값이 없으면 현재 값을 최초 기준값으로 저장하고 Telegram 알림은 보내지 않습니다.
4. 점수의 절대 변동폭이 `5` 이상이거나 rating이 바뀌면 Telegram 알림을 보냅니다. rating은 앞뒤 공백과 대소문자를 무시해 비교하며, 이전 rating이 빈값 또는 `unknown`이면 rating 변경 알림은 보내지 않습니다.
5. Telegram 전송 성공 후에만 KV 기준값을 갱신합니다. 알림을 보내지 않거나 전송이 실패하면 기준값을 유지하므로 작은 점수 변동도 누적해 비교합니다. dryRun에서는 전송과 KV 저장을 모두 생략합니다.

### 코스피200 야간선물

야간선물 전용 cron은 월~금 시작하는 야간 세션의 18:00부터 다음 날 05:30 KST까지 nightkospi.com 시세 API에서 코스피200 야간선물 가격을 30분마다 확인합니다. 매시간 CNN cron은 선물을 조회하지 않으며, 수동 실행은 기존처럼 CNN과 선물을 모두 확인합니다. 최신 가격은 아래 KV key에 저장됩니다:

```text
last-kospi-night-futures
```

1. 야간 세션 시간대가 아니면 선물 확인을 건너뜁니다.
2. 세션의 첫 확인에서는 현재가만 기준값으로 저장합니다.
3. 같은 세션의 이후 확인에서 이전 저장가 대비 `0.5%` 이상 변동하면 Telegram 알림을 보냅니다.
4. 확인할 때마다 현재가를 KV에 저장합니다.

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
  "source": "manual",
  "kospiNightFutures": {
    "sessionDate": "2026-06-03",
    "formattedDate": "2026-06-04",
    "currentPrice": 858.9,
    "changePercent": -0.01,
    "previousPrice": 853.75,
    "previousDate": "2026-06-03",
    "difference": 5.15,
    "differencePercent": 0.6,
    "notified": true,
    "skipped": false,
    "dryRun": false,
    "source": "manual"
  }
}
```

## 스케줄

현재 cron 설정(UTC):

```cron
0 * * * MON-FRI
*/30 9-20 * * MON-FRI
```

첫 번째 cron은 UTC 기준 월~금 매시 정각에 CNN만 확인하며, KST 월요일 09:00부터 토요일 08:00까지 매시 정각에 해당합니다. 두 번째 cron은 UTC 월~금 09:00부터 20:30까지 30분마다 야간선물만 확인하며, KST 월~금 18:00부터 다음 날 05:30까지에 해당합니다(토요일 새벽 포함).

Cloudflare의 숫자 요일에서 `1`은 일요일이므로, 월~금은 `MON-FRI`로 명시합니다.
