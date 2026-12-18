import { env } from '../../../config/env';

export interface AiCompletionResult {
  content: string;
  provider: string;
  model: string;
}

export async function generateOpenAiCompatibleCompletion(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs: number = 10000
): Promise<AiCompletionResult | null> {
  if (!env.AI_EFFECTIVE_API_KEY || !env.AI_BASE_URL) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `${env.AI_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.AI_EFFECTIVE_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        temperature: 0.2,
        max_tokens: 350,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      return null;
    }

    return {
      content,
      provider: env.AI_PROVIDER,
      model: env.AI_MODEL,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
