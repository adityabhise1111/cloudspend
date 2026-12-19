import { env } from '../config/env';

export interface AiCompletionResult {
  content: string;
  provider: string;
  model: string;
}

function normalizeModelId(model: string, baseUrl: string): string {
  const trimmed = model.trim();
  if (baseUrl.includes('openrouter.ai') && trimmed === 'openrouter/:free') {
    return 'openrouter/free';
  }
  return trimmed;
}

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

async function callChatCompletions(
  endpoint: string,
  apiKey: string,
  model: string,
  messages: LlmChatMessage[],
  signal: AbortSignal
): Promise<{ ok: boolean; status: number; content: string | null }> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 750,
      messages,
    }),
    signal,
  });

  if (!response.ok) {
    return { ok: false, status: response.status, content: null };
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content?.trim() || null;
  return { ok: true, status: response.status, content };
}

export async function generateOpenAiCompatibleChat(
  messages: LlmChatMessage[],
  timeoutMs: number = 12000
): Promise<AiCompletionResult | null> {
  if (!env.AI_EFFECTIVE_API_KEY || !env.AI_BASE_URL) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const baseUrl = env.AI_BASE_URL.replace(/\/+$/, '');
    const endpoint = `${baseUrl}/chat/completions`;
    let model = normalizeModelId(env.AI_MODEL, baseUrl);

    let result = await callChatCompletions(
      endpoint,
      env.AI_EFFECTIVE_API_KEY,
      model,
      messages,
      controller.signal
    );

    if (!result.ok && result.status === 400 && baseUrl.includes('openrouter.ai') && model !== 'openrouter/free') {
      model = 'openrouter/free';
      result = await callChatCompletions(
        endpoint,
        env.AI_EFFECTIVE_API_KEY,
        model,
        messages,
        controller.signal
      );
    }

    if (!result.ok || !result.content) {
      if (env.NODE_ENV !== 'test') {
        console.warn(`AI provider returned status ${result.status}; using deterministic fallback.`);
      }
      return null;
    }

    return {
      content: result.content,
      provider: env.AI_PROVIDER,
      model,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateOpenAiCompatibleCompletion(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number = 12000
): Promise<AiCompletionResult | null> {
  return generateOpenAiCompatibleChat(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    timeoutMs
  );
}
