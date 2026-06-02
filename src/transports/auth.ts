import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

/**
 * Validate a bearer token from an HTTP request's Authorization header.
 * Uses constant-time comparison to prevent timing attacks.
 */
export function validateBearerToken(request: IncomingMessage, expectedToken: string): boolean {
  const header = request.headers['authorization'];
  if (!header || typeof header !== 'string') return false;

  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) return false;

  const submitted = match[1];
  if (submitted.length !== expectedToken.length) return false;

  const a = Buffer.from(submitted, 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  return timingSafeEqual(a, b);
}
