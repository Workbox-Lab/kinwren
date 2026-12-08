/** Runtime configuration, read from EXPO_PUBLIC_* variables inlined by Expo at build time. */

export interface RuntimeConfig {
  useEmulators: boolean;
  emulatorHost: string;
}

export function readRuntimeConfig(env: Record<string, string | undefined>): RuntimeConfig {
  return {
    useEmulators: env.EXPO_PUBLIC_USE_EMULATORS === 'true',
    // 10.0.2.2 is how the Android emulator reaches the host machine.
    emulatorHost: env.EXPO_PUBLIC_EMULATOR_HOST || '10.0.2.2',
  };
}

export const EMULATOR_PORTS = { auth: 19099, firestore: 18080, functions: 15001 } as const;

/** Expo inlines EXPO_PUBLIC_* only for literal `process.env.NAME` references, so list them here. */
export function runtimeConfigFromExpo(): RuntimeConfig {
  return readRuntimeConfig({
    EXPO_PUBLIC_USE_EMULATORS: process.env.EXPO_PUBLIC_USE_EMULATORS,
    EXPO_PUBLIC_EMULATOR_HOST: process.env.EXPO_PUBLIC_EMULATOR_HOST,
  });
}
