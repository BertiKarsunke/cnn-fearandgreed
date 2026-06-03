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

type RunSource = "scheduled" | "manual";

const CNN_INDEX_URL = "https://edition.cnn.com/markets/fear-and-greed";
const CNN_API_BASE_URL = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata";
const LAST_INDEX_KEY = "last-fear-and-greed-index";
const NOTIFICATION_THRESHOLD = 5;
const CRON_SCHEDULE = "0 */6 * * 1-5";

function formatDate(date: Date): string {
	return date.toISOString().split("T")[0];
}

function formatScore(score: number): string {
	return score.toFixed(1);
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
): string {
	const fearAndGreed = data.fear_and_greed;
	const direction = difference > 0 ? "+" : "";
	const movementLabel = getMovementLabel(difference);

	return `📊 *CNN Fear & Greed Index (${formattedDate})*

- 🌡 *현재 수치:* ${formatScore(fearAndGreed.score)} (${fearAndGreed.rating.toUpperCase()})
- 🧭 *이전 저장 수치:* ${formatScore(storedIndex.score)} (${storedIndex.date})
- 📊 *변동폭:* ${movementLabel} ${direction}${formatScore(difference)}
- 📉 *어제:* ${formatScore(fearAndGreed.previous_close)}
- 🔄 *1주 전:* ${formatScore(fearAndGreed.previous_1_week)}
- 📆 *1달 전:* ${formatScore(fearAndGreed.previous_1_month)}
- ⏳ *1년 전:* ${formatScore(fearAndGreed.previous_1_year)}

🔗 [CNN Fear & Greed Index](${CNN_INDEX_URL})`;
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
	const shouldNotify = Math.abs(difference) >= NOTIFICATION_THRESHOLD;

	if (shouldNotify && !dryRun) {
		const message = buildMessage(data, formattedDate, storedIndex, difference);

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

	return jsonResponse({
		ok: true,
		service: "cnn-fearandgreed",
		cron: CRON_SCHEDULE,
		notificationThreshold: NOTIFICATION_THRESHOLD,
		bindings: {
			chatIdConfigured: Boolean(env.CHAT_ID),
			telegramBotTokenConfigured: Boolean(env.TELEGRAM_BOT_TOKEN),
			manualRunTokenConfigured: Boolean(env.MANUAL_RUN_TOKEN),
			kvConfigured: Boolean(env.FEAR_AND_GREED_KV),
		},
		lastStoredIndex: storedIndex,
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

				const result = await processFearAndGreedIndex(env, "manual", isDryRun(request));

				return jsonResponse({ ok: true, ...result });
			}

			return jsonResponse({ ok: false, error: "Not found" }, { status: 404 });
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error";
			console.error("Manual CNN Fear & Greed Index request failed", error);

			return jsonResponse({ ok: false, error: message }, { status: 500 });
		}
	},
} satisfies ExportedHandler<WorkerEnv>;
