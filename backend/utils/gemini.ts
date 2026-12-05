import { env } from "../config/env";
import { AppError } from "../middlewares/errorHandler";

// AI providers used in order: the first one that is configured, not paused and
// under its own limits answers. If it fails or is full, the next one is tried.
// Every provider has its own per-minute / per-day cap (free quotas are per
// provider), and a pause after it says "too many requests".

const REQUEST_TIMEOUT_MS = 25_000;
const MAX_OUTPUT_TOKENS = 2048;
const TEMPERATURE = 0.4;

type FailKind = "limit" | "down" | "bad" | "blocked";

class ProviderError extends Error {
  kind: FailKind;
  pauseMs: number;
  constructor(kind: FailKind, message: string, pauseMs = 0) {
    super(message);
    this.kind = kind;
    this.pauseMs = pauseMs;
  }
}

interface Provider {
  name: string;
  enabled: boolean;
  maxPerMinute: number;
  maxPerDay: number;
  call: (
    system: string,
    prompt: string,
    signal: AbortSignal
  ) => Promise<unknown>;
  recent: number[];
  dayKey: string;
  dayCount: number;
  pausedUntil: number;
}

// ---------- shared helpers ----------

const parseJsonText = (text: string): unknown => {
  // models sometimes wrap the JSON in ```json ... ``` even when told not to
  const json = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(json);
  } catch {
    throw new ProviderError("bad", "unparseable JSON");
  }
};

// Turns a failed HTTP answer into a ProviderError (what to do next)
const errorFromResponse = async (
  name: string,
  response: Response
): Promise<ProviderError> => {
  // Logged for YOU (wrong model name, bad key, blocked region...)
  const detail = await response.text().catch(() => "");
  console.error(`${name} error ${response.status}: ${detail.slice(0, 500)}`);

  if (response.status === 429) return new ProviderError("limit", "429", 60_000);
  if (response.status >= 500) return new ProviderError("down", "5xx", 30_000);
  // 400/401/403/404 = wrong key or model: don't hammer it, wait 10 minutes
  return new ProviderError("down", String(response.status), 10 * 60_000);
};

// ---------- Gemini ----------

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";
const GEMINI_BLOCKED = ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"];

const callGemini = async (
  system: string,
  prompt: string,
  signal: AbortSignal
): Promise<unknown> => {
  const model = env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL;
  const response = await fetch(
    `${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY ?? "", // never sent to the browser
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: TEMPERATURE,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          responseMimeType: "application/json",
        },
      }),
      signal,
    }
  );
  if (!response.ok) throw await errorFromResponse("gemini", response);

  const data: any = await response.json();
  if (data?.promptFeedback?.blockReason) {
    throw new ProviderError("blocked", "blocked");
  }
  const candidate = data?.candidates?.[0];
  const reason: string | undefined = candidate?.finishReason;
  if (reason && GEMINI_BLOCKED.includes(reason)) {
    throw new ProviderError("blocked", "blocked");
  }
  // MAX_TOKENS = the JSON was cut in the middle: it would not parse
  if (!candidate || (reason && reason !== "STOP")) {
    throw new ProviderError("bad", "incomplete");
  }

  const text: string = (candidate.content?.parts ?? [])
    .filter((part: any) => typeof part?.text === "string" && !part.thought)
    .map((part: any) => part.text)
    .join("");
  return parseJsonText(text);
};

// ---------- Groq and OpenRouter (same "chat completions" format) ----------

const callOpenAiCompatible =
  (
    name: string,
    baseUrl: string,
    key: string,
    model: string,
    extraBody: Record<string, unknown> = {}
  ) =>
  async (
    system: string,
    prompt: string,
    signal: AbortSignal
  ): Promise<unknown> => {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        temperature: TEMPERATURE,
        max_tokens: MAX_OUTPUT_TOKENS,
        response_format: { type: "json_object" },
        ...extraBody,
      }),
      signal,
    });
    if (!response.ok) throw await errorFromResponse(name, response);

    const data: any = await response.json();
    const choice = data?.choices?.[0];
    if (choice?.finish_reason === "content_filter") {
      throw new ProviderError("blocked", "blocked");
    }
    if (!choice || choice.finish_reason === "length") {
      throw new ProviderError("bad", "incomplete");
    }
    const text = choice.message?.content;
    if (typeof text !== "string") throw new ProviderError("bad", "empty");
    return parseJsonText(text);
  };

// ---------- the chain ----------

const createProvider = (
  config: Pick<
    Provider,
    "name" | "enabled" | "maxPerMinute" | "maxPerDay" | "call"
  >
): Provider => ({
  ...config,
  recent: [],
  dayKey: "",
  dayCount: 0,
  pausedUntil: 0,
});

const providers: Provider[] = [
  createProvider({
    name: "gemini",
    enabled: Boolean(env.GEMINI_API_KEY),
    maxPerMinute: env.GEMINI_MAX_RPM ?? 10,
    maxPerDay: env.GEMINI_MAX_PER_DAY ?? 200,
    call: callGemini,
  }),
  createProvider({
    name: "groq",
    enabled: Boolean(env.GROQ_API_KEY),
    maxPerMinute: env.GROQ_MAX_RPM ?? 15,
    maxPerDay: env.GROQ_MAX_PER_DAY ?? 300,
    call: callOpenAiCompatible(
      "groq",
      "https://api.groq.com/openai/v1",
      env.GROQ_API_KEY ?? "",
      env.GROQ_MODEL || "openai/gpt-oss-120b",
      // the gpt-oss models "think" first: keep it short so the JSON isn't cut
      (env.GROQ_MODEL || "openai/gpt-oss-120b").startsWith("openai/gpt-oss")
        ? { reasoning_effort: "low" }
        : {}
    ),
  }),
  createProvider({
    name: "openrouter",
    // needs a model on purpose: pick a free one from openrouter.ai/models
    enabled: Boolean(env.OPENROUTER_API_KEY && env.OPENROUTER_MODEL),
    maxPerMinute: env.OPENROUTER_MAX_RPM ?? 10,
    maxPerDay: env.OPENROUTER_MAX_PER_DAY ?? 40,
    call: callOpenAiCompatible(
      "openrouter",
      "https://openrouter.ai/api/v1",
      env.OPENROUTER_API_KEY ?? "",
      env.OPENROUTER_MODEL ?? ""
    ),
  }),
];

// Kept under the old name so no other file has to change:
// true when AT LEAST ONE provider has a key.
export const isGeminiConfigured = (): boolean =>
  providers.some((provider) => provider.enabled);

const busyError = () =>
  new AppError(
    "The AI assistant is busy or has reached its limit. Please try again later.",
    429
  );

// true = this provider may be used now (and the call is counted)
const reserveSlot = (provider: Provider): boolean => {
  const now = Date.now();
  if (now < provider.pausedUntil) return false;

  const today = new Date().toISOString().slice(0, 10);
  if (today !== provider.dayKey) {
    provider.dayKey = today;
    provider.dayCount = 0;
  }
  if (provider.dayCount >= provider.maxPerDay) return false;

  while (provider.recent.length > 0 && now - provider.recent[0] > 60_000) {
    provider.recent.shift();
  }
  if (provider.recent.length >= provider.maxPerMinute) return false;

  provider.recent.push(now);
  provider.dayCount += 1;
  return true;
};

// Sends one request and returns the parsed JSON answer
export const generateJson = async ({
  system,
  prompt,
}: {
  system: string;
  prompt: string;
}): Promise<unknown> => {
  const active = providers.filter((provider) => provider.enabled);
  if (active.length === 0) {
    throw new AppError("The AI assistant is not configured", 503);
  }

  let limited = false;

  for (const provider of active) {
    if (!reserveSlot(provider)) {
      limited = true;
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      return await provider.call(system, prompt, controller.signal);
    } catch (error) {
      if (error instanceof ProviderError) {
        // a text problem, not a provider problem: another AI would refuse too
        if (error.kind === "blocked") {
          throw new AppError(
            "The AI could not process this text. Try rewording it.",
            422
          );
        }
        if (error.pauseMs > 0) {
          provider.pausedUntil = Date.now() + error.pauseMs;
        }
        if (error.kind === "limit") limited = true;
      } else if ((error as Error).name === "AbortError") {
        console.error(`${provider.name} took too long`);
      } else {
        console.error(
          `${provider.name} request failed:`,
          (error as Error).message
        );
      }
      console.warn(
        `AI provider "${provider.name}" failed, trying the next one`
      );
    } finally {
      clearTimeout(timer);
    }
  }

  if (limited) throw busyError();
  throw new AppError("The AI assistant is unavailable right now", 503);
};
