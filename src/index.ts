type WorkerEnv = Env & {
	TELEGRAM_BOT_TOKEN: string;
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
};

type SendResult = {
	formattedDate: string;
	currentScore: number;
	previousScore: number | null;
	difference: number | null;
	notified: boolean;
};

const CNN_INDEX_URL = "https://edition.cnn.com/markets/fear-and-greed";
const CNN_API_BASE_URL = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata";
const LAST_INDEX_KEY = "last-fear-and-greed-index";
const NOTIFICATION_THRESHOLD = 5;

function formatDate(date: Date): string {
	return date.toISOString().split("T")[0];
}

function formatScore(score: number): string {
	return score.toFixed(1);
}

function buildMessage(data: FearAndGreedResponse, formattedDate: string, previousScore: number, difference: number): string {
	const fearAndGreed = data.fear_and_greed;
	const direction = difference > 0 ? "+" : "";

	return `📊 *CNN Fear & Greed Index (${formattedDate})*

- 🌡 *현재 수치:* ${formatScore(fearAndGreed.score)} (${fearAndGreed.rating.toUpperCase()})
- 🧭 *이전 저장 수치:* ${formatScore(previousScore)}
- 📊 *변동폭:* ${direction}${formatScore(difference)}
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
	const storedIndex = await env.FEAR_AND_GREED_KV.get<StoredFearAndGreedIndex>(LAST_INDEX_KEY, "json");

	if (!storedIndex || typeof storedIndex.score !== "number") {
		return null;
	}

	return storedIndex;
}

async function storeIndex(env: WorkerEnv, data: FearAndGreedResponse, formattedDate: string): Promise<void> {
	await env.FEAR_AND_GREED_KV.put(
		LAST_INDEX_KEY,
		JSON.stringify({
			score: data.fear_and_greed.score,
			rating: data.fear_and_greed.rating,
			date: formattedDate,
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

async function processFearAndGreedIndex(env: WorkerEnv, date = new Date()): Promise<SendResult> {
	const formattedDate = formatDate(date);
	const data = await fetchFearAndGreed(formattedDate);
	const storedIndex = await getStoredIndex(env);
	const currentScore = data.fear_and_greed.score;

	if (!storedIndex) {
		await storeIndex(env, data, formattedDate);

		return {
			formattedDate,
			currentScore,
			previousScore: null,
			difference: null,
			notified: false,
		};
	}

	const difference = currentScore - storedIndex.score;
	const shouldNotify = Math.abs(difference) >= NOTIFICATION_THRESHOLD;

	if (shouldNotify) {
		const message = buildMessage(data, formattedDate, storedIndex.score, difference);

		await sendTelegramMessage(env, message);
	}

	await storeIndex(env, data, formattedDate);

	return {
		formattedDate,
		currentScore,
		previousScore: storedIndex.score,
		difference,
		notified: shouldNotify,
	};
}

export default {
	async scheduled(event, env, ctx): Promise<void> {
		const result = await processFearAndGreedIndex(env, new Date(event.scheduledTime));
		console.log(
			result.notified
				? `CNN Fear & Greed Index message sent for ${result.formattedDate}`
				: `CNN Fear & Greed Index message skipped for ${result.formattedDate}`,
		);
	},

	async fetch(request, env, ctx): Promise<Response> {
		try {
			const result = await processFearAndGreedIndex(env);
			return Response.json(result);
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown error";
			return new Response(`Error: ${message}`, { status: 500 });
		}
	},
} satisfies ExportedHandler<WorkerEnv>;
