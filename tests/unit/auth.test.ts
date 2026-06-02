import { describe, it, expect } from 'vitest';
import type { IncomingMessage } from 'node:http';
import { validateBearerToken } from '../../src/transports/auth.js';

function fakeRequest(authorization?: string): IncomingMessage {
  return { headers: { authorization } } as unknown as IncomingMessage;
}

describe('validateBearerToken', () => {
  const token = 'test-secret-token-12345';

  it('accepts a valid bearer token', () => {
    expect(validateBearerToken(fakeRequest(`Bearer ${token}`), token)).toBe(true);
  });

  it('rejects a missing Authorization header', () => {
    expect(validateBearerToken(fakeRequest(undefined), token)).toBe(false);
  });

  it('rejects an empty Authorization header', () => {
    expect(validateBearerToken(fakeRequest(''), token)).toBe(false);
  });

  it('rejects a wrong token', () => {
    expect(validateBearerToken(fakeRequest('Bearer wrong-token'), token)).toBe(false);
  });

  it('rejects a non-Bearer scheme', () => {
    expect(validateBearerToken(fakeRequest(`Basic ${token}`), token)).toBe(false);
  });

  it('rejects Bearer without a token value', () => {
    expect(validateBearerToken(fakeRequest('Bearer '), token)).toBe(false);
  });

  it('is case-insensitive on the Bearer keyword', () => {
    expect(validateBearerToken(fakeRequest(`bearer ${token}`), token)).toBe(true);
    expect(validateBearerToken(fakeRequest(`BEARER ${token}`), token)).toBe(true);
  });

  it('rejects token with different length (avoids timingSafeEqual throw)', () => {
    expect(validateBearerToken(fakeRequest('Bearer short'), token)).toBe(false);
    expect(validateBearerToken(fakeRequest('Bearer a-much-longer-token-that-is-different-length'), token)).toBe(false);
  });
});
