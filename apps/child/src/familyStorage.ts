import type { FamilyStorage } from '@kinwren/shared';
import * as SecureStore from 'expo-secure-store';

const KEY = 'kinwren.familyId';

/**
 * Keeps the family id between app starts in the Android Keystore-backed store. The id is not a
 * secret, but expo-secure-store is the one small Expo module for this: no native config, no
 * permission, and values are not restored from cloud backup to another phone.
 */
export const familyStorage: FamilyStorage = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (familyId) => SecureStore.setItemAsync(KEY, familyId),
  remove: () => SecureStore.deleteItemAsync(KEY),
};
