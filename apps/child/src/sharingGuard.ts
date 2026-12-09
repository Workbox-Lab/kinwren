import * as SecureStore from 'expo-secure-store';

const KEY = 'kinwren.locationSharing';

/**
 * The task guard. Saved when the child starts sharing, as the id of the family it was started
 * for. The background task reads it before every write and stops when it is missing or does not
 * match the saved family id. Removal and sign-out delete it. Same store as the family id.
 */
export const sharingGuard = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (familyId: string) => SecureStore.setItemAsync(KEY, familyId),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
