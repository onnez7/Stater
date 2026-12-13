import type { AiCloudProvider, AiLocality, AiRoutingMode } from '@stater/validators';

export interface LlmToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LlmToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  tool_call_id?: string;
  tool_calls?: LlmToolCall[];
  attachments?: Array<{
    mimeType: string;
    base64Data: string;
  }>;
}

export interface LlmChatResponse {
  content: string;
  toolCalls: LlmToolCall[];
  provider: 'ollama' | 'openai' | 'gemini';
  locality: AiLocality;
  model: string;
  fallbackUsed: boolean;
}

export interface AiRouterConfig {
  routingMode: AiRoutingMode;
  cloudProvider: AiCloudProvider;
  ollamaBaseUrl: string;
  ollamaModel: string;
  openaiApiUrl?: string;
  openaiApiKey?: string | null;
  openaiModel: string;
  geminiApiUrl?: string;
  geminiApiKey?: string | null;
  geminiModel: string;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs = 25_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} em ${url}: ${text.slice(0, 240) || res.statusText}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export class OllamaClient {
  private readonly baseUrl: string;

  constructor(baseUrl = 'http://localhost:11434') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async listModels(): Promise<Array<{ name: string; size?: number }>> {
    const data = await fetchJsonWithTimeout<{
      models?: Array<{ name?: string; model?: string; size?: number }>;
    }>(`${this.baseUrl}/api/tags`, { method: 'GET' }, 5_000);

    return (data.models ?? [])
      .map((m) => ({
        name: m.name ?? m.model ?? '',
        size: m.size,
      }))
      .filter((m) => Boolean(m.name));
  }

  async chat(params: {
    model: string;
    messages: LlmChatMessage[];
    tools?: LlmToolDefinition[];
    temperature?: number;
  }): Promise<Omit<LlmChatResponse, 'fallbackUsed'>> {
    const payloadMessages = params.messages.map((m) => {
      const base: Record<string, unknown> = {
        role: m.role,
        content: m.content,
      };
      if (m.tool_calls && m.tool_calls.length > 0) {
        base.tool_calls = m.tool_calls.map((tc) => {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
          } catch {
            parsedArgs = {};
          }
          return {
            function: {
              name: tc.function.name,
              arguments: parsedArgs,
            },
          };
        });
      }
      if (m.attachments && m.attachments.length > 0) {
        const imgs = m.attachments
          .filter((a) => a.mimeType.startsWith('image/'))
          .map((a) => a.base64Data);
        if (imgs.length > 0) base.images = imgs;
      }
      return base;
    });

    const data = await fetchJsonWithTimeout<{
      model?: string;
      message?: {
        content?: string;
        tool_calls?: Array<{
          id?: string;
          function?: { name?: string; arguments?: Record<string, unknown> | string };
        }>;
      };
    }>(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: params.model,
        stream: false,
        messages: payloadMessages,
        ...(params.tools && params.tools.length > 0 ? { tools: params.tools } : {}),
        options: {
          temperature: params.temperature ?? 0.2,
        },
      }),
    });

    const toolCalls: LlmToolCall[] = (data.message?.tool_calls ?? [])
      .filter((tc) => Boolean(tc.function?.name))
      .map((tc, idx) => ({
        id: tc.id ?? `ollama_call_${Date.now()}_${idx}`,
        type: 'function',
        function: {
          name: tc.function!.name!,
          arguments:
            typeof tc.function!.arguments === 'string'
              ? tc.function!.arguments
              : JSON.stringify(tc.function!.arguments ?? {}),
        },
      }));

    return {
      content: data.message?.content ?? '',
      toolCalls,
      provider: 'ollama',
      locality: 'local',
      model: data.model ?? params.model,
    };
  }

  async embed(model: string, input: string): Promise<number[] | null> {
    try {
      const legacy = await fetchJsonWithTimeout<{ embedding?: number[] }>(
        `${this.baseUrl}/api/embeddings`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, prompt: input }),
        },
        8_000,
      );
      if (Array.isArray(legacy.embedding) && legacy.embedding.length > 0) {
        return legacy.embedding;
      }
    } catch {
      // Fallback to /api/embed
    }

    try {
      const modern = await fetchJsonWithTimeout<{ embeddings?: number[][] }>(
        `${this.baseUrl}/api/embed`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, input }),
        },
        8_000,
      );
      if (Array.isArray(modern.embeddings?.[0]) && modern.embeddings[0].length > 0) {
        return modern.embeddings[0];
      }
    } catch {
      return null;
    }

    return null;
  }
}

export class OpenAiClient {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl = 'https://api.openai.com/v1',
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async chat(params: {
    model: string;
    messages: LlmChatMessage[];
    tools?: LlmToolDefinition[];
    temperature?: number;
  }): Promise<Omit<LlmChatResponse, 'fallbackUsed'>> {
    const payloadMessages = params.messages.map((m) => {
      if (m.role === 'user' && m.attachments?.some((a) => a.mimeType.startsWith('image/'))) {
        const parts: Array<Record<string, unknown>> = [{ type: 'text', text: m.content }];
        for (const att of m.attachments) {
          if (att.mimeType.startsWith('image/')) {
            parts.push({
              type: 'image_url',
              image_url: { url: `data:${att.mimeType};base64,${att.base64Data}` },
            });
          }
        }
        return { role: 'user', content: parts };
      }

      const msg: Record<string, unknown> = {
        role: m.role,
        content: m.content,
      };
      if (m.name) msg.name = m.name;
      if (m.tool_call_id) msg.tool_call_id = m.tool_call_id;
      if (m.tool_calls && m.tool_calls.length > 0) msg.tool_calls = m.tool_calls;
      return msg;
    });

    const data = await fetchJsonWithTimeout<{
      model?: string;
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: LlmToolCall[];
        };
      }>;
    }>(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages: payloadMessages,
        ...(params.tools && params.tools.length > 0 ? { tools: params.tools } : {}),
        temperature: params.temperature ?? 0.2,
      }),
    });

    const choice = data.choices?.[0]?.message;
    return {
      content: choice?.content ?? '',
      toolCalls: choice?.tool_calls ?? [],
      provider: 'openai',
      locality: 'cloud',
      model: data.model ?? params.model,
    };
  }

  async transcribeAudio(params: {
    buffer: Uint8Array;
    filename: string;
    mimeType: string;
    model?: string;
  }): Promise<string> {
    const form = new FormData();
    const copy = new Uint8Array(params.buffer);
    form.append('file', new Blob([copy], { type: params.mimeType }), params.filename);
    form.append('model', params.model ?? 'whisper-1');
    form.append('language', 'pt');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch(`${this.baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}` },
        body: form,
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`OpenAI Whisper (${res.status}): ${text}`);
      }
      const json = (await res.json()) as { text?: string };
      return (json.text ?? '').trim();
    } finally {
      clearTimeout(timer);
    }
  }
}

export class GeminiClient {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    baseUrl = 'https://generativelanguage.googleapis.com',
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async chat(params: {
    model: string;
    messages: LlmChatMessage[];
    tools?: LlmToolDefinition[];
    temperature?: number;
  }): Promise<Omit<LlmChatResponse, 'fallbackUsed'>> {
    const systemTexts = params.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .filter(Boolean);

    const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];

    for (const m of params.messages) {
      if (m.role === 'system') continue;

      if (m.role === 'user') {
        const parts: Array<Record<string, unknown>> = [{ text: m.content }];
        for (const att of m.attachments ?? []) {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.base64Data,
            },
          });
        }
        contents.push({ role: 'user', parts });
      } else if (m.role === 'assistant') {
        const parts: Array<Record<string, unknown>> = [];
        if (m.content) parts.push({ text: m.content });
        for (const tc of m.tool_calls ?? []) {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
          } catch {
            parsedArgs = {};
          }
          parts.push({
            functionCall: {
              name: tc.function.name,
              args: parsedArgs,
            },
          });
        }
        if (parts.length > 0) contents.push({ role: 'model', parts });
      } else if (m.role === 'tool') {
        let respObj: Record<string, unknown> = {};
        try {
          respObj = JSON.parse(m.content || '{}') as Record<string, unknown>;
        } catch {
          respObj = { result: m.content };
        }
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: m.name ?? 'tool',
                response: respObj,
              },
            },
          ],
        });
      }
    }

    const endpoint = `${this.baseUrl}/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: params.temperature ?? 0.2,
      },
    };

    if (systemTexts.length > 0) {
      body.systemInstruction = { parts: [{ text: systemTexts.join('\n\n') }] };
    }

    if (params.tools && params.tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: params.tools.map((t) => ({
            name: t.function.name,
            description: t.function.description,
            parameters: t.function.parameters,
          })),
        },
      ];
    }

    const data = await fetchJsonWithTimeout<{
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string;
            functionCall?: { name?: string; args?: Record<string, unknown> };
          }>;
        };
      }>;
    }>(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const textParts: string[] = [];
    const toolCalls: LlmToolCall[] = [];

    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]!;
      if (part.text) textParts.push(part.text);
      if (part.functionCall?.name) {
        toolCalls.push({
          id: `gemini_call_${Date.now()}_${i}`,
          type: 'function',
          function: {
            name: part.functionCall.name,
            arguments: JSON.stringify(part.functionCall.args ?? {}),
          },
        });
      }
    }

    return {
      content: textParts.join('\n').trim(),
      toolCalls,
      provider: 'gemini',
      locality: 'cloud',
      model: params.model,
    };
  }
}

export class WhisperClient {
  private readonly baseUrl: string;

  constructor(baseUrl = 'http://localhost:8000') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async transcribeAudio(params: {
    buffer: Uint8Array;
    filename: string;
    mimeType: string;
    model?: string;
  }): Promise<string> {
    const form = new FormData();
    const copy = new Uint8Array(params.buffer);
    form.append('file', new Blob([copy], { type: params.mimeType }), params.filename);
    form.append('model', params.model ?? 'Systran/faster-whisper-small');
    form.append('language', 'pt');

    const url = this.baseUrl.endsWith('/v1')
      ? `${this.baseUrl}/audio/transcriptions`
      : `${this.baseUrl}/v1/audio/transcriptions`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Whisper (${res.status}): ${text || res.statusText}`);
      }
      const json = (await res.json()) as { text?: string };
      return (json.text ?? '').trim();
    } finally {
      clearTimeout(timer);
    }
  }
}

async function runCloudChat(
  config: AiRouterConfig,
  params: { messages: LlmChatMessage[]; tools?: LlmToolDefinition[]; temperature?: number },
  fallbackUsed: boolean,
): Promise<LlmChatResponse> {
  const tryOrder: AiCloudProvider[] =
    config.cloudProvider === 'openai' ? ['openai', 'gemini'] : ['gemini', 'openai'];

  let lastError: Error | null = null;
  for (const prov of tryOrder) {
    if (prov === 'openai' && config.openaiApiKey) {
      try {
        const client = new OpenAiClient(config.openaiApiKey, config.openaiApiUrl);
        const res = await client.chat({
          model: config.openaiModel,
          messages: params.messages,
          tools: params.tools,
          temperature: params.temperature,
        });
        return { ...res, fallbackUsed };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }
    if (prov === 'gemini' && config.geminiApiKey) {
      try {
        const client = new GeminiClient(config.geminiApiKey, config.geminiApiUrl);
        const res = await client.chat({
          model: config.geminiModel,
          messages: params.messages,
          tools: params.tools,
          temperature: params.temperature,
        });
        return { ...res, fallbackUsed };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }
  }

  throw lastError ?? new Error('Nenhuma chave de API em nuvem (OpenAI/Gemini) configurada.');
}

export async function routeLlmChat(
  config: AiRouterConfig,
  params: {
    messages: LlmChatMessage[];
    tools?: LlmToolDefinition[];
    temperature?: number;
  },
): Promise<LlmChatResponse> {
  if (config.routingMode === 'cloud_only') {
    return runCloudChat(config, params, false);
  }

  const ollama = new OllamaClient(config.ollamaBaseUrl);
  try {
    const res = await ollama.chat({
      model: config.ollamaModel,
      messages: params.messages,
      tools: params.tools,
      temperature: params.temperature,
    });
    return { ...res, fallbackUsed: false };
  } catch (err) {
    if (config.routingMode === 'local_only') {
      throw err;
    }
    return runCloudChat(config, params, true);
  }
}
