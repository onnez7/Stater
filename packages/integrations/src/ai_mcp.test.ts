import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GeminiClient,
  OllamaClient,
  routeLlmChat,
  type AiRouterConfig,
} from './ai-providers';
import {
  buildOAuthAuthorizationServerMetadata,
  buildOAuthProtectedResourceMetadata,
  generateOpaqueToken,
  hashOpaqueToken,
  verifyPkceS256,
} from './mcp-protocol';

describe('AI providers & MCP protocol helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('verifies PKCE S256 challenges and opaque token hashes', () => {
    const verifier = 'stater_pkce_verifier_secret_string_123456';
    const challenge = createHash('sha256').update(verifier, 'utf8').digest('base64url');

    expect(verifyPkceS256(verifier, challenge)).toBe(true);
    expect(verifyPkceS256('wrong-verifier', challenge)).toBe(false);

    const tok = generateOpaqueToken('st_mcp_');
    expect(tok.startsWith('st_mcp_')).toBe(true);
    expect(hashOpaqueToken(tok)).toHaveLength(64);
  });

  it('builds OAuth 2.1 protected resource & authorization server metadata', () => {
    const prm = buildOAuthProtectedResourceMetadata('https://api.stater.local/');
    expect(prm.resource).toBe('https://api.stater.local/mcp');
    expect(prm.scopes_supported).toEqual(['mcp:read', 'mcp:write']);

    const asMeta = buildOAuthAuthorizationServerMetadata('https://api.stater.local/');
    expect(asMeta.authorization_endpoint).toBe('https://api.stater.local/oauth/authorize');
    expect(asMeta.token_endpoint).toBe('https://api.stater.local/oauth/token');
    expect(asMeta.code_challenge_methods_supported).toEqual(['S256']);
  });

  it('routes local-first to Ollama and falls back to Gemini on Ollama error', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Ollama down', { status: 500 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      functionCall: {
                        name: 'get_net_worth',
                        args: {},
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const cfg: AiRouterConfig = {
      routingMode: 'local_then_cloud',
      cloudProvider: 'gemini',
      ollamaBaseUrl: 'http://localhost:11434',
      ollamaModel: 'qwen3:14b',
      openaiModel: 'gpt-4.1-mini',
      geminiModel: 'gemini-2.5-flash',
      geminiApiKey: 'test-gemini-key',
    };

    const res = await routeLlmChat(cfg, {
      messages: [{ role: 'user', content: 'Qual meu patrimonio?' }],
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.provider).toBe('gemini');
    expect(res.locality).toBe('cloud');
    expect(res.fallbackUsed).toBe(true);
    expect(res.toolCalls[0]?.function.name).toBe('get_net_worth');
  });

  it('parses Ollama and Gemini responses directly', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            model: 'qwen3:14b',
            message: {
              content: 'Verificando seus gastos.',
              tool_calls: [
                { function: { name: 'spending_report', arguments: { days: 30 } } },
              ],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: 'Resposta Gemini OK' }] } },
            ],
          }),
          { status: 200 },
        ),
      );

    const ollama = new OllamaClient('http://localhost:11434');
    const oRes = await ollama.chat({
      model: 'qwen3:14b',
      messages: [{ role: 'user', content: 'Gastos do mes' }],
    });
    expect(oRes.locality).toBe('local');
    expect(oRes.toolCalls[0]?.function.name).toBe('spending_report');

    const gemini = new GeminiClient('gem-key');
    const gRes = await gemini.chat({
      model: 'gemini-2.5-flash',
      messages: [{ role: 'user', content: 'Oi' }],
    });
    expect(gRes.content).toBe('Resposta Gemini OK');
    expect(gRes.locality).toBe('cloud');
  });
});
