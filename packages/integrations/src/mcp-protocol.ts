import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function generateOpaqueToken(prefix = 'st_mcp_'): string {
  return `${prefix}${randomBytes(24).toString('base64url')}`;
}

export function hashOpaqueToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!codeVerifier || !codeChallenge) return false;
  const computed = createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');
  const bufA = Buffer.from(computed, 'utf8');
  const bufB = Buffer.from(codeChallenge, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export type JsonRpcId = string | number | null;

export interface McpJsonRpcRequest {
  jsonrpc: string;
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export function mcpOk(id: JsonRpcId, result: unknown): McpJsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

export function mcpError(
  id: JsonRpcId,
  code: number,
  message: string,
  data?: unknown,
): McpJsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    error: { code, message, ...(data !== undefined ? { data } : {}) },
  };
}

export function buildOAuthProtectedResourceMetadata(origin: string) {
  const cleanOrigin = origin.replace(/\/$/, '');
  return {
    resource: `${cleanOrigin}/mcp`,
    authorization_servers: [cleanOrigin],
    scopes_supported: ['mcp:read', 'mcp:write'],
    bearer_methods_supported: ['header'],
    resource_documentation: `${cleanOrigin}/ai`,
  };
}

export function buildOAuthAuthorizationServerMetadata(origin: string) {
  const cleanOrigin = origin.replace(/\/$/, '');
  return {
    issuer: cleanOrigin,
    authorization_endpoint: `${cleanOrigin}/oauth/authorize`,
    token_endpoint: `${cleanOrigin}/oauth/token`,
    registration_endpoint: `${cleanOrigin}/oauth/register`,
    scopes_supported: ['mcp:read', 'mcp:write'],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
  };
}
