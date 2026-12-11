type WorkerEnv = Env & {
	TELEGRAM_BOT_TOKEN: string;
	MANUAL_RUN_TOKEN: string;
	CHAT_ID: string;
	FEAR_AND_GREED_KV: KVNamespace;
};

type FearAndGreedResponse = {
	fear_and_greed: {
		score: number;
		rating: string;
		previous_close: number;
		previous_1_week: number;
		previous_1_month: number;
		previous_1_year: number;
	};
};

type StoredFearAndGreedIndex = {
	score: number;
	rating: string;
	date: string;
	updatedAt: string;
	source: RunSource;
};

type SendResult = {
	formattedDate: string;
	currentScore: number;
	currentRating: string;
	previousScore: number | null;
	previousDate: string | null;
	difference: number | null;
	notified: boolean;
	dryRun: boolean;
	source: RunSource;
};

type KospiNightFuturesQuote = {
	symbol: string;
	name: string;
	currentPrice: number;
	change: number;
	changePercent: number;
	volume: number;
	high: number;
	low: number;
	open: number;
	prevClose: number;
	timestamp: string;
	session: string;
};

type KospiNightFuturesResponse = {
	data: KospiNightFuturesQuote;
};

type StoredKospiNightFutures = {
	price: number;
	changePercent: number;
	sessionDate: string;
	date: string;
	updatedAt: string;
	source: RunSource;
};

type KospiNightFuturesResult = {
	sessionDate: string;
	formattedDate: string;
	currentPrice: number | null;
	changePercent: number | null;
	previousPrice: number | null;
	previousDate: string | null;
	difference: number | null;
	differencePercent: number | null;
	notified: boolean;
	skipped: boolean;
	dryRun: boolean;
	source: RunSource;
};

type RunSource = "scheduled" | "manual";

const CNN_INDEX_URL = "https://edition.cnn.com/markets/fear-and-greed";
const CNN_API_BASE_URL = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata";
const LAST_INDEX_KEY = "last-fear-and-greed-index";
const NOTIFICATION_THRESHOLD = 5;
const KOSPI_NIGHT_FUTURES_URL = "https://nightkospi.com";
const KOSPI_NIGHT_FUTURES_API_URL = "https://nightkospi.com/api/futures/quote";
const LAST_KOSPI_NIGHT_FUTURES_KEY = "last-kospi-night-futures";
const KOSPI_NIGHT_FUTURES_NOTIFICATION_THRESHOLD_PERCENT = 0.5;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const CRON_SCHEDULE = "0 */6 * * MON-FRI";
// Keep this expression in sync with triggers.crons in wrangler.jsonc.
const KOSPI_NIGHT_FUTURES_CRON = "*/30 9-20 * * MON-FRI";

function formatDate(date: Date): string {
	return date.toISOString().split("T")[0];
}

function formatScore(score: number): string {
	return score.toFixed(1);
}

function formatPrice(price: number): string {
	return price.toFixed(2);
}

function formatPercent(percent: number): string {
	return percent.toFixed(2);
}

function getKstDateParts(date: Date): { date: string; hour: number } {
	const kst = new Date(date.getTime() + KST_OFFSET_MS);

	return { date: kst.toISOString().split("T")[0], hour: kst.getUTCHours() };
}

function getNightSessionDate(date: Date): string {
	const { date: kstDate, hour } = getKstDateParts(date);

	if (hour >= 18) {
		return kstDate;
	}

	const previousDay = new Date(date.getTime() + KST_OFFSET_MS - 24 * 60 * 60 * 1000);

	return previousDay.toISOString().split("T")[0];
}

function isNightSessionTime(date: Date): boolean {
	const { hour } = getKstDateParts(date);

	return hour >= 18 || hour < 6;
}

function jsonResponse(data: unknown, init?: ResponseInit): Response {
	return Response.json(data, {
		...init,
		headers: {
			"Cache-Control": "no-store",
			...init?.headers,
		},
	});
}

function getMovementLabel(difference: number): string {
	if (difference > 0) {
		return "상승";
	}

	if (difference < 0) {
		return "하락";
	}

	return "변동 없음";
}

function buildMessage(
	data: FearAndGreedResponse,
	formattedDate: string,
	storedIndex: StoredFearAndGreedIndex,
	difference: number,
	ratingChanged: boolean,
): string {
	const fearAndGreed = data.fear_and_greed;
	const direction = difference > 0 ? "+" : "";
	const movementLabel = getMovementLabel(difference);
	const rating = ratingChanged
		? `${storedIndex.rating.trim().toUpperCase()} → ${fearAndGreed.rating.trim().toUpperCase()}`
		: fearAndGreed.rating.toUpperCase();

	return `📊 *CNN Fear & Greed Index (${formattedDate})*

- 🌡 *현재 수치:* ${formatScore(fearAndGreed.score)} (${rating})
- 🧭 *이전 저장 수치:* ${formatScore(storedIndex.score)} (${storedIndex.date})
- 📊 *변동폭:* ${movementLabel} ${direction}${formatScore(difference)}
- 📉 *어제:* ${formatScore(fearAndGreed.previous_close)}
- 🔄 *1주 전:* ${formatScore(fearAndGreed.previous_1_week)}
- 📆 *1달 전:* ${formatScore(fearAndGreed.previous_1_month)}
- ⏳ *1년 전:* ${formatScore(fearAndGreed.previous_1_year)}

🔗 [CNN Fear & Greed Index](${CNN_INDEX_URL})`;
}

function buildKospiNightFuturesMessage(
	quote: KospiNightFuturesQuote,
	formattedDate: string,
	storedFutures: StoredKospiNightFutures,
	difference: number,
	differencePercent: number,
): string {
	const direction = difference > 0 ? "+" : "";
	const changeDirection = quote.change > 0 ? "+" : "";
	const movementLabel = getMovementLabel(difference);

	return `🌙 *코스피200 야간선물 (${formattedDate})*

- 📈 *현재가:* ${formatPrice(quote.currentPrice)} (${changeDirection}${formatPercent(quote.changePercent)}%)
- 🧭 *이전 저장가:* ${formatPrice(storedFutures.price)} (${storedFutures.date})
- 📊 *변동폭:* ${movementLabel} ${direction}${formatPrice(difference)} (${direction}${formatPercent(differencePercent)}%)
- 🔙 *주간 종가:* ${formatPrice(quote.prevClose)}
- 📦 *거래량:* ${quote.volume.toLocaleString("en-US")}

🔗 [코스피200 야간선물](${KOSPI_NIGHT_FUTURES_URL})`;
}

async function fetchFearAndGreed(formattedDate: string): Promise<FearAndGreedResponse> {
	const response = await fetch(`${CNN_API_BASE_URL}/${formattedDate}`, {
		method: "GET",
		headers: {
			"User-Agent":
				"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
			Referer: CNN_INDEX_URL,
		},
	});

	if (!response.ok) {
		throw new Error(`Failed to fetch CNN API: ${response.status}`);
	}

	return response.json();
}

async function fetchKospiNightFutures(): Promise<KospiNightFuturesQuote> {
	const response = await fetch(KOSPI_NIGHT_FUTURES_API_URL, {
		method: "GET",
		headers: {
			"User-Agent":
				"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
			Referer: KOSPI_NIGHT_FUTURES_URL,
		},
	});

	if (!response.ok) {
		throw new Error(`Failed to fetch KOSPI night futures API: ${response.status}`);
	}

	const body = (await response.json()) as Partial<KospiNightFuturesResponse>;
	const quote = body.data;

	if (!quote || typeof quote.currentPrice !== "number") {
		throw new Error("Unexpected KOSPI night futures API response");
	}

	return quote;
}

async function getStoredIndex(env: WorkerEnv): Promise<StoredFearAndGreedIndex | null> {
	const storedIndex = await env.FEAR_AND_GREED_KV.get<Partial<StoredFearAndGreedIndex>>(LAST_INDEX_KEY, "json");

	if (!storedIndex || typeof storedIndex.score !== "number") {
		return null;
	}

	return {
		score: storedIndex.score,
		rating: typeof storedIndex.rating === "string" ? storedIndex.rating : "unknown",
		date: typeof storedIndex.date === "string" ? storedIndex.date : "unknown",
		updatedAt: typeof storedIndex.updatedAt === "string" ? storedIndex.updatedAt : "unknown",
		source: storedIndex.source === "scheduled" || storedIndex.source === "manual" ? storedIndex.source : "scheduled",
	};
}

async function storeIndex(env: WorkerEnv, data: FearAndGreedResponse, formattedDate: string, source: RunSource): Promise<void> {
	await env.FEAR_AND_GREED_KV.put(
		LAST_INDEX_KEY,
		JSON.stringify({
			score: data.fear_and_greed.score,
			rating: data.fear_and_greed.rating,
			date: formattedDate,
			updatedAt: new Date().toISOString(),
			source,
		} satisfies StoredFearAndGreedIndex),
	);
}

async function getStoredKospiNightFutures(env: WorkerEnv): Promise<StoredKospiNightFutures | null> {
	const storedFutures = await env.FEAR_AND_GREED_KV.get<Partial<StoredKospiNightFutures>>(LAST_KOSPI_NIGHT_FUTURES_KEY, "json");

	if (!storedFutures || typeof storedFutures.price !== "number") {
		return null;
	}

	return {
		price: storedFutures.price,
		changePercent: typeof storedFutures.changePercent === "number" ? storedFutures.changePercent : 0,
		sessionDate: typeof storedFutures.sessionDate === "string" ? storedFutures.sessionDate : "unknown",
		date: typeof storedFutures.date === "string" ? storedFutures.date : "unknown",
		updatedAt: typeof storedFutures.updatedAt === "string" ? storedFutures.updatedAt : "unknown",
		source: storedFutures.source === "scheduled" || storedFutures.source === "manual" ? storedFutures.source : "scheduled",
	};
}

async function storeKospiNightFutures(
	env: WorkerEnv,
	quote: KospiNightFuturesQuote,
	sessionDate: string,
	formattedDate: string,
	source: RunSource,
): Promise<void> {
	await env.FEAR_AND_GREED_KV.put(
		LAST_KOSPI_NIGHT_FUTURES_KEY,
		JSON.stringify({
			price: quote.currentPrice,
			changePercent: quote.changePercent,
			sessionDate,
			date: formattedDate,
			updatedAt: new Date().toISOString(),
			source,
		} satisfies StoredKospiNightFutures),
	);
}

async function sendTelegramMessage(env: WorkerEnv, message: string): Promise<void> {
	const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			chat_id: env.CHAT_ID,
			text: message,
			parse_mode: "Markdown",
		}),
	});

	if (!response.ok) {
		throw new Error(`Failed to send Telegram message: ${response.status}`);
	}
}

async function processFearAndGreedIndex(env: WorkerEnv, source: RunSource, dryRun = false, date = new Date()): Promise<SendResult> {
	const formattedDate = formatDate(date);
	const data = await fetchFearAndGreed(formattedDate);
	const storedIndex = await getStoredIndex(env);
	const currentScore = data.fear_and_greed.score;
	const currentRating = data.fear_and_greed.rating;

	if (!storedIndex) {
		if (!dryRun) {
			await storeIndex(env, data, formattedDate, source);
		}

		return {
			formattedDate,
			currentScore,
			currentRating,
			previousScore: null,
			previousDate: null,
			difference: null,
			notified: false,
			dryRun,
			source,
		};
	}

	const difference = currentScore - storedIndex.score;
	const previousRating = storedIndex.rating.trim().toLowerCase();
	const ratingChanged = previousRating !== "" && previousRating !== "unknown" && previousRating !== currentRating.trim().toLowerCase();
	const shouldNotify = Math.abs(difference) >= NOTIFICATION_THRESHOLD || ratingChanged;

	if (shouldNotify && !dryRun) {
		const message = buildMessage(data, formattedDate, storedIndex, difference, ratingChanged);

		await sendTelegramMessage(env, message);
	}

	if (!dryRun) {
		await storeIndex(env, data, formattedDate, source);
	}

	return {
		formattedDate,
		currentScore,
		currentRating,
		previousScore: storedIndex.score,
		previousDate: storedIndex.date,
		difference,
		notified: shouldNotify && !dryRun,
		dryRun,
		source,
	};
}

async function processKospiNightFutures(env: WorkerEnv, source: RunSource, dryRun = false, date = new Date()): Promise<KospiNightFuturesResult> {
	const sessionDate = getNightSessionDate(date);
	const { date: formattedDate } = getKstDateParts(date);

	const skippedResult: KospiNightFuturesResult = {
		sessionDate,
		formattedDate,
		currentPrice: null,
		changePercent: null,
		previousPrice: null,
		previousDate: null,
		difference: null,
		differencePercent: null,
		notified: false,
		skipped: true,
		dryRun,
		source,
	};

	if (!isNightSessionTime(date)) {
		return skippedResult;
	}

	const quote = await fetchKospiNightFutures();

	if (quote.session !== "night") {
		return {
			...skippedResult,
			currentPrice: quote.currentPrice,
			changePercent: quote.changePercent,
		};
	}

	const storedFutures = await getStoredKospiNightFutures(env);
	const currentPrice = quote.currentPrice;

	if (!storedFutures || storedFutures.sessionDate !== sessionDate) {
		if (!dryRun) {
			await storeKospiNightFutures(env, quote, sessionDate, formattedDate, source);
		}

		return {
			sessionDate,
			formattedDate,
			currentPrice,
			changePercent: quote.changePercent,
			previousPrice: null,
			previousDate: null,
			difference: null,
			differencePercent: null,
			notified: false,
			skipped: false,
			dryRun,
			source,
		};
	}

	const difference = currentPrice - storedFutures.price;
	const differencePercent = (difference / storedFutures.price) * 100;
	const shouldNotify = Math.abs(differencePercent) >= KOSPI_NIGHT_FUTURES_NOTIFICATION_THRESHOLD_PERCENT;

	if (shouldNotify && !dryRun) {
		const message = buildKospiNightFuturesMessage(quote, formattedDate, storedFutures, difference, differencePercent);

		await sendTelegramMessage(env, message);
	}

	if (!dryRun) {
		await storeKospiNightFutures(env, quote, sessionDate, formattedDate, source);
	}

	return {
		sessionDate,
		formattedDate,
		currentPrice,
		changePercent: quote.changePercent,
		previousPrice: storedFutures.price,
		previousDate: storedFutures.date,
		difference,
		differencePercent,
		notified: shouldNotify && !dryRun,
		skipped: false,
		dryRun,
		source,
	};
}

function getRequestToken(request: Request): string | null {
	const authorization = request.headers.get("Authorization");

	if (authorization?.startsWith("Bearer ")) {
		return authorization.slice("Bearer ".length).trim();
	}

	return new URL(request.url).searchParams.get("token");
}

function isAuthorizedManualRun(request: Request, env: WorkerEnv): boolean {
	const requestToken = getRequestToken(request);

	return Boolean(env.MANUAL_RUN_TOKEN && requestToken && requestToken === env.MANUAL_RUN_TOKEN);
}

function isDryRun(request: Request): boolean {
	return new URL(request.url).searchParams.get("dryRun") === "true";
}

async function getStatus(env: WorkerEnv): Promise<Response> {
	const storedIndex = await getStoredIndex(env);
	const storedKospiNightFutures = await getStoredKospiNightFutures(env);

	return jsonResponse({
		ok: true,
		service: "cnn-fearandgreed",
		cron: CRON_SCHEDULE,
		notificationThreshold: NOTIFICATION_THRESHOLD,
		kospiNightFuturesNotificationThresholdPercent: KOSPI_NIGHT_FUTURES_NOTIFICATION_THRESHOLD_PERCENT,
		bindings: {
			chatIdConfigured: Boolean(env.CHAT_ID),
			telegramBotTokenConfigured: Boolean(env.TELEGRAM_BOT_TOKEN),
			manualRunTokenConfigured: Boolean(env.MANUAL_RUN_TOKEN),
			kvConfigured: Boolean(env.FEAR_AND_GREED_KV),
		},
		lastStoredIndex: storedIndex,
		lastStoredKospiNightFutures: storedKospiNightFutures,
	});
}

export default {
	async scheduled(event, env, ctx): Promise<void> {
		if (event.cron === KOSPI_NIGHT_FUTURES_CRON) {
			try {
				const futuresResult = await processKospiNightFutures(env, "scheduled", false, new Date(event.scheduledTime));
				console.log(
					futuresResult.notified
						? `KOSPI night futures message sent for ${futuresResult.formattedDate}`
						: `KOSPI night futures message skipped for ${futuresResult.formattedDate}`,
				);
			} catch (error) {
				console.error("Scheduled KOSPI night futures run failed", error);
				throw error;
			}

			return;
		}

		try {
			const result = await processFearAndGreedIndex(env, "scheduled", false, new Date(event.scheduledTime));
			console.log(
				result.notified
					? `CNN Fear & Greed Index message sent for ${result.formattedDate}`
					: `CNN Fear & Greed Index message skipped for ${result.formattedDate}`,
			);
		} catch (error) {
			console.error("Scheduled CNN Fear & Greed Index run failed", error);
			throw error;
		}
	},

	async fetch(request, env, ctx): Promise<Response> {
		const url = new URL(request.url);

		try {
			if (request.method === "GET" && url.pathname === "/") {
				return getStatus(env);
			}

			if (url.pathname === "/run" && request.method !== "POST") {
				return jsonResponse({ ok: false, error: "Method not allowed" }, { status: 405 });
			}

			if (url.pathname === "/run" && request.method === "POST") {
				if (!isAuthorizedManualRun(request, env)) {
					return jsonResponse({ ok: false, error: "Unauthorized" }, { status: 401 });
				}

				const dryRun = isDryRun(request);
				const result = await processFearAndGreedIndex(env, "manual", dryRun);

				let kospiNightFutures: KospiNightFuturesResult | { error: string };

				try {
					kospiNightFutures = await processKospiNightFutures(env, "manual", dryRun);
				} catch (error) {
					kospiNightFutures = { error: error instanceof Error ? error.message : "Unknown error" };
				}

				return jsonResponse({ ok: true, ...result, kospiNightFutures });
			}

			return jsonResponse({ ok: false, error: "Not found" }, { status: 404 });
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error";
			console.error("Manual CNN Fear & Greed Index request failed", error);

			return jsonResponse({ ok: false, error: message }, { status: 500 });
		}
	},
} satisfies ExportedHandler<WorkerEnv>;
