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
	anchorScore: number;
	anchorDate: string;
	stageLevel: number;
	conditionCount: number;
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

type MarketIndicators = {
	vix: number;
	qqqDrawdownPercent: number;
	qqqRsi: number;
	qqqDeviation200Percent: number;
	conditions: boolean[];
	conditionCount: number;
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
	anchorPrice: number;
	anchorDate: string;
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
const CRON_SCHEDULE = "*/10 * * * *";
const STAGE_THRESHOLDS = [20, 15, 10, 5];
const VIX_THRESHOLD = 40;
const QQQ_DRAWDOWN_THRESHOLD_PERCENT = -30;
const QQQ_RSI_THRESHOLD = 30;
const QQQ_DEVIATION200_THRESHOLD_PERCENT = -20;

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

function getStageLevel(score: number): number {
	return STAGE_THRESHOLDS.filter((threshold) => score < threshold).length;
}

function buildMessage(
	data: FearAndGreedResponse,
	formattedDate: string,
	storedIndex: StoredFearAndGreedIndex,
	difference: number,
	stageNote: string | null = null,
): string {
	const fearAndGreed = data.fear_and_greed;
	const direction = difference > 0 ? "+" : "";
	const movementLabel = getMovementLabel(difference);

	return `📊 *CNN Fear & Greed Index (${formattedDate})*

- 🌡 *현재 수치:* ${formatScore(fearAndGreed.score)} (${fearAndGreed.rating.toUpperCase()})
- 🧭 *마지막 알림 수치:* ${formatScore(storedIndex.score)} (${storedIndex.date})
- 📊 *변동폭:* ${movementLabel} ${direction}${formatScore(difference)} (마지막 알림 기준)${stageNote ? `\n- 🚨 *단계:* ${stageNote}` : ""}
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
- 🧭 *마지막 알림가:* ${formatPrice(storedFutures.price)} (${storedFutures.date})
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

async function fetchYahooDaily(symbol: string): Promise<{ price: number; closes: number[] }> {
	const response = await fetch(
		`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=2y&interval=1d`,
		{ headers: { "User-Agent": "Mozilla/5.0" } },
	);

	if (!response.ok) {
		throw new Error(`Failed to fetch Yahoo chart ${symbol}: ${response.status}`);
	}

	const body = (await response.json()) as {
		chart: {
			result: Array<{
				meta: { regularMarketPrice: number };
				indicators: { adjclose?: Array<{ adjclose: Array<number | null> }>; quote: Array<{ close: Array<number | null> }> };
			}>;
		};
	};
	const result = body.chart.result[0];
	const raw = result.indicators.adjclose?.[0]?.adjclose ?? result.indicators.quote[0].close;
	const closes = raw.filter((value): value is number => typeof value === "number");

	return { price: result.meta.regularMarketPrice, closes };
}

function computeRsi(closes: number[], period = 14): number {
	let gain = 0;
	let loss = 0;

	for (let i = closes.length - period; i < closes.length; i++) {
		const change = closes[i] - closes[i - 1];
		if (change > 0) gain += change;
		else loss -= change;
	}

	if (loss === 0) return 100;
	const rs = gain / period / (loss / period);
	return 100 - 100 / (1 + rs);
}

async function fetchMarketIndicators(fearScore: number): Promise<MarketIndicators | null> {
	try {
		const [vixData, qqqData] = await Promise.all([fetchYahooDaily("%5EVIX"), fetchYahooDaily("QQQ")]);
		const closes = qqqData.closes;
		const last = closes[closes.length - 1];
		const high252 = Math.max(...closes.slice(-252));
		const sma200 = closes.slice(-200).reduce((sum, value) => sum + value, 0) / 200;
		const indicators: MarketIndicators = {
			vix: vixData.price,
			qqqDrawdownPercent: (last / high252 - 1) * 100,
			qqqRsi: computeRsi(closes),
			qqqDeviation200Percent: (last / sma200 - 1) * 100,
			conditions: [],
			conditionCount: 0,
		};
		indicators.conditions = [
			fearScore < 10,
			indicators.vix >= VIX_THRESHOLD,
			indicators.qqqDrawdownPercent <= QQQ_DRAWDOWN_THRESHOLD_PERCENT,
			indicators.qqqRsi <= QQQ_RSI_THRESHOLD,
			indicators.qqqDeviation200Percent <= QQQ_DEVIATION200_THRESHOLD_PERCENT,
		];
		indicators.conditionCount = indicators.conditions.filter(Boolean).length;
		return indicators;
	} catch (error) {
		console.error("Failed to fetch market indicators", error);
		return null;
	}
}

function buildIndicatorsSection(indicators: MarketIndicators, fearScore: number): string {
	const mark = (on: boolean) => (on ? "🔴" : "⚪");
	const c = indicators.conditions;

	return `\n\n🧭 *복합 조건 ${indicators.conditionCount}/5 점등*
- ${mark(c[0])} 공포지수 ${formatScore(fearScore)} (기준 10 미만)
- ${mark(c[1])} VIX ${indicators.vix.toFixed(1)} (기준 40 이상)
- ${mark(c[2])} QQQ 252일 고점 대비 ${indicators.qqqDrawdownPercent.toFixed(1)}% (기준 -30% 이하)
- ${mark(c[3])} QQQ RSI ${indicators.qqqRsi.toFixed(1)} (기준 30 이하)
- ${mark(c[4])} QQQ 200일선 이격 ${indicators.qqqDeviation200Percent.toFixed(1)}% (기준 -20% 이하)`;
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
		anchorScore: typeof storedIndex.anchorScore === "number" ? storedIndex.anchorScore : storedIndex.score,
		anchorDate: typeof storedIndex.anchorDate === "string" ? storedIndex.anchorDate : (typeof storedIndex.date === "string" ? storedIndex.date : "unknown"),
		stageLevel: typeof storedIndex.stageLevel === "number" ? storedIndex.stageLevel : getStageLevel(storedIndex.score),
		conditionCount: typeof storedIndex.conditionCount === "number" ? storedIndex.conditionCount : 0,
		rating: typeof storedIndex.rating === "string" ? storedIndex.rating : "unknown",
		date: typeof storedIndex.date === "string" ? storedIndex.date : "unknown",
		updatedAt: typeof storedIndex.updatedAt === "string" ? storedIndex.updatedAt : "unknown",
		source: storedIndex.source === "scheduled" || storedIndex.source === "manual" ? storedIndex.source : "scheduled",
	};
}

async function storeIndex(
	env: WorkerEnv,
	data: FearAndGreedResponse,
	formattedDate: string,
	source: RunSource,
	anchorScore: number,
	anchorDate: string,
	stageLevel: number,
	conditionCount: number,
): Promise<void> {
	await env.FEAR_AND_GREED_KV.put(
		LAST_INDEX_KEY,
		JSON.stringify({
			score: data.fear_and_greed.score,
			anchorScore,
			anchorDate,
			stageLevel,
			conditionCount,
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
		anchorPrice: typeof storedFutures.anchorPrice === "number" ? storedFutures.anchorPrice : storedFutures.price,
		anchorDate: typeof storedFutures.anchorDate === "string" ? storedFutures.anchorDate : (typeof storedFutures.date === "string" ? storedFutures.date : "unknown"),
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
	anchorPrice: number,
	anchorDate: string,
): Promise<void> {
	await env.FEAR_AND_GREED_KV.put(
		LAST_KOSPI_NIGHT_FUTURES_KEY,
		JSON.stringify({
			price: quote.currentPrice,
			anchorPrice,
			anchorDate,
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
			await storeIndex(env, data, formattedDate, source, currentScore, formattedDate, getStageLevel(currentScore), 0);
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

	const indicators = await fetchMarketIndicators(currentScore);
	const difference = currentScore - storedIndex.anchorScore;
	const stageLevel = getStageLevel(currentScore);
	const stageEntered = stageLevel > storedIndex.stageLevel;
	const stageRecovered = storedIndex.stageLevel > 0 && stageLevel === 0;
	const conditionIncreased = indicators !== null && indicators.conditionCount > storedIndex.conditionCount;
	const shouldNotify =
		Math.abs(difference) >= NOTIFICATION_THRESHOLD || stageEntered || stageRecovered || conditionIncreased;

	if (shouldNotify && !dryRun) {
		const stageNote = stageEntered
			? `공포지수 ${STAGE_THRESHOLDS[stageLevel - 1]} 미만 단계 진입`
			: stageRecovered
				? "공포지수 20 이상 회복"
				: null;
		const message =
			buildMessage(
				data,
				formattedDate,
				{ ...storedIndex, score: storedIndex.anchorScore, date: storedIndex.anchorDate },
				difference,
				stageNote,
			) + (indicators ? buildIndicatorsSection(indicators, currentScore) : "");

		await sendTelegramMessage(env, message);
	}

	if (!dryRun) {
		await storeIndex(
			env,
			data,
			formattedDate,
			source,
			shouldNotify ? currentScore : storedIndex.anchorScore,
			shouldNotify ? formattedDate : storedIndex.anchorDate,
			stageLevel,
			indicators ? indicators.conditionCount : storedIndex.conditionCount,
		);
	}

	return {
		formattedDate,
		currentScore,
		currentRating,
		previousScore: storedIndex.anchorScore,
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
			await storeKospiNightFutures(env, quote, sessionDate, formattedDate, source, currentPrice, formattedDate);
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

	const difference = currentPrice - storedFutures.anchorPrice;
	const differencePercent = (difference / storedFutures.anchorPrice) * 100;
	const shouldNotify = Math.abs(differencePercent) >= KOSPI_NIGHT_FUTURES_NOTIFICATION_THRESHOLD_PERCENT;

	if (shouldNotify && !dryRun) {
		const message = buildKospiNightFuturesMessage(
			quote,
			formattedDate,
			{ ...storedFutures, price: storedFutures.anchorPrice, date: storedFutures.anchorDate },
			difference,
			differencePercent,
		);

		await sendTelegramMessage(env, message);
	}

	if (!dryRun) {
		await storeKospiNightFutures(
			env,
			quote,
			sessionDate,
			formattedDate,
			source,
			shouldNotify ? currentPrice : storedFutures.anchorPrice,
			shouldNotify ? formattedDate : storedFutures.anchorDate,
		);
	}

	return {
		sessionDate,
		formattedDate,
		currentPrice,
		changePercent: quote.changePercent,
		previousPrice: storedFutures.anchorPrice,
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

		try {
			const futuresResult = await processKospiNightFutures(env, "scheduled", false, new Date(event.scheduledTime));
			console.log(
				futuresResult.notified
					? `KOSPI night futures message sent for ${futuresResult.formattedDate}`
					: `KOSPI night futures message skipped for ${futuresResult.formattedDate}`,
			);
		} catch (error) {
			console.error("Scheduled KOSPI night futures run failed", error);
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
