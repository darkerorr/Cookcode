import { describe, expect, it } from 'vitest';
import { ProviderError, redactSecrets, validateBaseUrl, joinUrl, num, posInt } from './index';

describe('redactSecrets', () => {
  it('masks common key formats', () => {
    const text = 'key sk-abcdef1234567890 and nvapi-AAAABBBBCCCC and hf_abcdefghijk Bearer xyz.abc.def12345';
    const out = redactSecrets(text);
    expect(out).not.toContain('sk-abcdef');
    expect(out).not.toContain('nvapi-AAAA');
    expect(out).not.toContain('hf_abcdef');
    expect(out).toContain('Bearer [redacted]');
  });
  it('masks query-string keys and explicit secrets', () => {
    expect(redactSecrets('GET /models?key=AIzaSECRET&x=1')).toBe('GET /models?key=[redacted]&x=1');
    expect(redactSecrets('echo mysecretvalue', ['mysecretvalue'])).toBe('echo [redacted]');
  });
  it('ProviderError redacts its messages', () => {
    const err = new ProviderError({ kind: 'auth', message: 'bad key sk-1234567890abc', providerMessage: 'sk-1234567890abc' });
    expect(err.message).not.toContain('sk-1234567890abc');
    expect(err.providerMessage).toBe('[redacted]');
    expect(err.retryable).toBe(false);
  });
});

describe('validateBaseUrl', () => {
  it('accepts and normalizes https', () => {
    expect(validateBaseUrl(' https://api.openai.com/v1/ ')).toEqual({ ok: true, url: 'https://api.openai.com/v1', local: false });
  });
  it('accepts http only for local hosts', () => {
    expect(validateBaseUrl('http://localhost:11434/v1')).toMatchObject({ ok: true, local: true });
    expect(validateBaseUrl('http://192.168.1.20:1234/v1')).toMatchObject({ ok: true, local: true });
    expect(validateBaseUrl('http://api.example.com/v1').ok).toBe(false);
  });
  it('rejects credentials, fragments, queries and odd schemes', () => {
    expect(validateBaseUrl('https://user:pw@api.x.com').ok).toBe(false);
    expect(validateBaseUrl('https://api.x.com/#a').ok).toBe(false);
    expect(validateBaseUrl('https://api.x.com/?key=1').ok).toBe(false);
    expect(validateBaseUrl('file:///etc/passwd').ok).toBe(false);
    expect(validateBaseUrl('not a url').ok).toBe(false);
  });
  it('joins paths', () => {
    expect(joinUrl('https://a.b/v1/', '/models')).toBe('https://a.b/v1/models');
  });
});

describe('guards', () => {
  it('parses numbers defensively', () => {
    expect(num('0.000002')).toBe(0.000002);
    expect(num('abc')).toBeUndefined();
    expect(posInt(0)).toBeUndefined();
    expect(posInt('131072')).toBe(131072);
  });
});
