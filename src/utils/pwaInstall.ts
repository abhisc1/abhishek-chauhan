export type InstallPlatform = 'android' | 'ios' | 'desktop';

export function detectInstallPlatform(userAgent: string): InstallPlatform {
  const ua = userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  return 'desktop';
}

export function isStandaloneDisplayMode(
  matchMediaStandalone: boolean,
  navigatorStandalone?: boolean
): boolean {
  return Boolean(matchMediaStandalone || navigatorStandalone);
}

export function shouldShowInstallTrigger(isInstalled: boolean): boolean {
  return !isInstalled;
}

export function resolveInitialSectionFromSearch<T extends string>(
  search: string,
  allowedSections: readonly T[]
): T | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const requested = params.get('section');
    if (!requested) return null;
    const match = allowedSections.find((s) => s === requested);
    return match ?? null;
  } catch {
    return null;
  }
}
