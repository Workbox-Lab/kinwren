import { describe, expect, it } from 'vitest';
import { BAD_SIGN_IN, friendlyError, isOfflineError } from './authErrors';

const err = (code: string) => ({ code });

describe('friendlyError', () => {
  it('gives one message for a wrong password and an unknown email', () => {
    const wrong = friendlyError(err('auth/wrong-password'));
    expect(friendlyError(err('auth/user-not-found'))).toBe(wrong);
    expect(friendlyError(err('auth/invalid-credential'))).toBe(wrong);
    expect(wrong).toBe(BAD_SIGN_IN);
  });

  it('maps every code the screens can show to its own plain text', () => {
    const codes = [
      'auth/invalid-email',
      'auth/email-already-in-use',
      'auth/weak-password',
      'auth/user-disabled',
      'auth/too-many-requests',
      'auth/network-request-failed',
      'functions/resource-exhausted',
      'functions/not-found',
      'functions/already-exists',
      'functions/permission-denied',
      'functions/unauthenticated',
      'functions/invalid-argument',
      'functions/failed-precondition',
      'functions/unavailable',
    ];
    for (const code of codes) {
      const text = friendlyError(err(code));
      expect(text, code).not.toBe('Something went wrong. Try again.');
      expect(text, code).not.toMatch(/auth\/|functions\/|firebase/i);
    }
  });

  it('accepts codes with or without the prefix', () => {
    expect(friendlyError(err('resource-exhausted'))).toBe(
      friendlyError(err('functions/resource-exhausted')),
    );
  });

  it('does not reveal whether a code was wrong, used or expired', () => {
    expect(friendlyError(err('functions/not-found'))).toMatch(/not valid or has expired/);
  });

  it('never shows raw error text', () => {
    expect(friendlyError(new Error('INTERNAL: secret server detail'))).toBe(
      'Something went wrong. Try again.',
    );
    expect(friendlyError(err('auth/some-new-code'))).toBe('Something went wrong. Try again.');
    expect(friendlyError(null)).toBe('Something went wrong. Try again.');
  });

  it('recognises offline errors', () => {
    expect(isOfflineError(err('auth/network-request-failed'))).toBe(true);
    expect(isOfflineError(err('functions/unavailable'))).toBe(true);
    expect(isOfflineError(err('auth/wrong-password'))).toBe(false);
  });
});
