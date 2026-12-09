import { describe, expect, it, vi } from 'vitest';
import {
  CODE_INVALID_MESSAGE,
  CODE_LOCKOUT_MESSAGE,
  PAIRING_NOTICE,
  accountCapability,
  childRoute,
  cleanCodeInput,
  pairingErrorMessage,
  parseCode,
  submitPairing,
  validateChildEntry,
} from './childSession';
import { createFamilyStore } from './familyStore';
import type { FamilyStorage } from './membership';
import { DISCLOSURE } from './locationSharing';
import { handleMembershipLost } from './membership';

const anon = { uid: 'kid', isAnonymous: true };
const base = { authReady: true, familyIdLoaded: true, removedMessage: null };

describe('code input', () => {
  it('accepts lower case, spaces, dashes and pasted text', () => {
    expect(parseCode('abcde-fghjk')).toBe('ABCDEFGHJK');
    expect(parseCode('  abcde fghjk \n')).toBe('ABCDEFGHJK');
    expect(parseCode('ABC DE-FG HJK')).toBe('ABCDEFGHJK');
    expect(cleanCodeInput('abc-de fg')).toBe('ABCDEFG');
  });
  it('rejects the wrong length and letters outside the alphabet', () => {
    expect(parseCode('ABCDE')).toBeNull();
    expect(parseCode('ABCDEFGHJKM')).toBeNull();
    expect(parseCode('ABCDE-FGHJ0')).toBeNull(); // 0 and O, I, L, 1 are not in the alphabet
  });
  it('needs a name and a valid code before anything is sent', () => {
    expect(validateChildEntry({ displayName: ' ', code: 'ABCDEFGHJK' })).toMatch(/name/);
    expect(validateChildEntry({ displayName: 'x'.repeat(61), code: 'ABCDEFGHJK' })).toMatch(/long/);
    expect(validateChildEntry({ displayName: 'Sam', code: 'abc' })).toMatch(/code/);
    expect(validateChildEntry({ displayName: 'Sam', code: 'abcde-fghjk' })).toBeNull();
  });
});

describe('submitPairing', () => {
  const form = { displayName: ' Sam ', code: 'abcde fghjk' };
  it('sends the cleaned code and trimmed name, then saves the id', async () => {
    const redeem = vi.fn().mockResolvedValue({ familyId: 'fam' });
    const saveFamilyId = vi.fn().mockResolvedValue(undefined);
    expect(await submitPairing(form, { redeem, saveFamilyId })).toEqual({
      ok: true,
      familyId: 'fam',
    });
    expect(redeem).toHaveBeenCalledWith({ code: 'ABCDEFGHJK', displayName: 'Sam' });
    expect(saveFamilyId).toHaveBeenCalledWith('fam');
  });
  it('does not call the server for an invalid form', async () => {
    const redeem = vi.fn();
    const r = await submitPairing(
      { displayName: 'Sam', code: 'bad' },
      { redeem, saveFamilyId: vi.fn() },
    );
    expect(r.ok).toBe(false);
    expect(redeem).not.toHaveBeenCalled();
  });
  it('a failed attempt returns text only: the form the screen holds is untouched and nothing is saved', async () => {
    const typed = { ...form };
    const saveFamilyId = vi.fn();
    const redeem = vi.fn().mockRejectedValue({ code: 'functions/not-found' });
    const r = await submitPairing(typed, { redeem, saveFamilyId });
    expect(r).toEqual({ ok: false, message: CODE_INVALID_MESSAGE });
    expect(typed).toEqual(form);
    expect(saveFamilyId).not.toHaveBeenCalled();
  });
  it('reports a save failure after a successful redeem and points to a parent', async () => {
    const r = await submitPairing(form, {
      redeem: async () => ({ familyId: 'fam' }),
      saveFamilyId: async () => {
        throw new Error('disk');
      },
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/remove this phone and make a new code/);
  });
});

describe('error text', () => {
  it('maps resource-exhausted to the 15 minute lockout', () => {
    expect(pairingErrorMessage({ code: 'functions/resource-exhausted' })).toBe(
      CODE_LOCKOUT_MESSAGE,
    );
    expect(CODE_LOCKOUT_MESSAGE).toMatch(/15 minutes/);
  });
  it('gives wrong, used and expired codes one message', () => {
    expect(pairingErrorMessage({ code: 'not-found' })).toBe(CODE_INVALID_MESSAGE);
    expect(pairingErrorMessage({ code: 'functions/not-found' })).toBe(CODE_INVALID_MESSAGE);
    expect(CODE_INVALID_MESSAGE).not.toMatch(/wrong code|expired code/i);
  });
  it('never calls the code wrong for offline, App Check, permission or unknown errors', () => {
    for (const code of ['unavailable', 'permission-denied', 'unauthenticated', 'internal', 'x']) {
      const m = pairingErrorMessage({ code });
      expect(m).not.toBe(CODE_INVALID_MESSAGE);
      expect(m).toMatch(/new code/); // residual-risk help
    }
    expect(pairingErrorMessage(new Error('boom'))).toMatch(/Something went wrong/);
  });
});

describe('notice', () => {
  const text = PAIRING_NOTICE.lines.join(' ');
  it('says what is shared, the notification, the only stop, and to trust the giver', () => {
    expect(text).toMatch(/where this phone is/);
    expect(text).toMatch(/notification/);
    expect(text).toMatch(/parent can stop sharing by removing this phone/);
    expect(text).toMatch(/stop it in Android settings, and your parents will see that it is off/);
    expect(text).toMatch(/does not listen, record audio or video, or take screenshots/);
    expect(text).toMatch(/know and trust the person who gave you this code/);
  });
  it('agrees with DISCLOSURE and claims no pause', () => {
    const disclosure = DISCLOSURE.body.join(' ');
    expect(disclosure).toMatch(/no pause button/);
    expect(disclosure).toMatch(/removing this phone from the family/);
    expect(text).toMatch(/no pause button/);
    // F1: sharing can also be stopped outside Kinwren, so "only a parent" is false.
    expect(text).not.toMatch(/only when a parent|only a parent|stops only|only a parent can/i);
    expect(disclosure).toMatch(
      /turn off location or notifications for Kinwren in Android settings/,
    );
    expect(disclosure).toMatch(/does not listen, record audio or video, or take screenshots/);
    expect(text).not.toMatch(/parent can pause|parents can pause|pause (it|sharing) from/i);
  });
});

describe('child route', () => {
  it('waits for auth and the saved id', () => {
    expect(childRoute({ ...base, authReady: false, user: null, familyId: null })).toBe('loading');
    expect(childRoute({ ...base, familyIdLoaded: false, user: null, familyId: null })).toBe(
      'loading',
    );
  });
  it('unpaired without a family id, with or without an anonymous user', () => {
    expect(childRoute({ ...base, user: null, familyId: null })).toBe('unpaired');
    expect(childRoute({ ...base, user: anon, familyId: null })).toBe('unpaired');
  });
  it('paired with an anonymous user and a family id', () => {
    expect(childRoute({ ...base, user: anon, familyId: 'fam' })).toBe('paired');
  });
  it('a saved family without a sign-in is signed-out, not paired', () => {
    expect(childRoute({ ...base, user: null, familyId: 'fam' })).toBe('signed-out');
  });
  it('an email account is never paired in the child app', () => {
    expect(childRoute({ ...base, user: { uid: 'p', isAnonymous: false }, familyId: 'fam' })).toBe(
      'unpaired',
    );
  });
  it('a removed message wins over everything', () => {
    expect(childRoute({ ...base, user: anon, familyId: 'fam', removedMessage: 'gone' })).toBe(
      'removed',
    );
  });
});

describe('account capability', () => {
  it('is off when unpaired or signed out and on when paired', () => {
    expect(accountCapability({ user: null, familyId: null, removedMessage: null })).toBe('off');
    expect(accountCapability({ user: anon, familyId: null, removedMessage: null })).toBe('off');
    expect(accountCapability({ user: null, familyId: 'fam', removedMessage: null })).toBe('off');
    expect(accountCapability({ user: anon, familyId: 'fam', removedMessage: null })).toBe('on');
  });
  it('is off while a removal message is showing', () => {
    expect(accountCapability({ user: anon, familyId: 'fam', removedMessage: 'gone' })).toBe('off');
  });
});

describe('removed, then a new code in the same session', () => {
  it('guard reset returns to unpaired and the next redeem pairs again', async () => {
    const saved = { id: 'old' as string | null };
    const store = createFamilyStore({
      get: async () => saved.id,
      set: async (id) => void (saved.id = id),
      remove: async () => void (saved.id = null),
    });
    await store.init();
    expect(childRoute({ ...base, user: anon, familyId: store.get() })).toBe('paired');

    // The member watch reports removal: local state and sign-in are cleared, a message is shown.
    let user: typeof anon | null = anon;
    const { message } = await handleMembershipLost({
      removeDeviceToken: async () => {},
      signOut: async () => void (user = null),
    });
    expect(saved.id).toBeNull();
    expect(childRoute({ ...base, user, familyId: store.get(), removedMessage: message })).toBe(
      'removed',
    );

    // "Enter a new code" clears the message only.
    expect(childRoute({ ...base, user, familyId: store.get(), removedMessage: null })).toBe(
      'unpaired',
    );

    // Same process: the next redeem signs in again and pairs.
    const r = await submitPairing(
      { displayName: 'Sam', code: 'abcde-fghjk' },
      {
        redeem: async () => {
          user = anon;
          return { familyId: 'new' };
        },
        saveFamilyId: (id) => store.set(id),
      },
    );
    expect(r.ok).toBe(true);
    expect(saved.id).toBe('new');
    expect(childRoute({ ...base, user, familyId: store.get() })).toBe('paired');
  });
});

describe('a failed save of the family id (review F2)', () => {
  const form = { displayName: 'Sam', code: 'abcde-fghjk' };
  const failing: FamilyStorage = {
    get: async () => null,
    set: async () => {
      throw new Error('disk full');
    },
    remove: async () => {},
  };
  it('keeps the phone unpaired and reports the failure', async () => {
    const store = createFamilyStore(failing);
    await store.init();
    const r = await submitPairing(form, {
      redeem: async () => ({ familyId: 'fam' }),
      saveFamilyId: (id) => store.set(id, { saveFirst: true }),
    });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/not paired/);
    expect(store.get()).toBeNull();
    expect(childRoute({ ...base, user: anon, familyId: store.get() })).toBe('unpaired');
  });
  it('still publishes null first, so removal stops sharing when the delete fails', async () => {
    const saved = { id: 'fam' as string | null };
    const store = createFamilyStore({
      get: async () => saved.id,
      set: async () => {},
      remove: async () => {
        throw new Error('delete failed');
      },
    });
    await store.init();
    await store.set(null, { saveFirst: true }).catch(() => {});
    expect(store.get()).toBeNull();
  });
  it('default set keeps publish-first for the parent app', async () => {
    const store = createFamilyStore(failing);
    await store.init();
    await store.set('fam').catch(() => {});
    expect(store.get()).toBe('fam');
  });
});
