import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectInstallPlatform,
  isStandaloneDisplayMode,
  resolveInitialSectionFromSearch,
  shouldShowInstallTrigger,
} from './pwaInstall';

describe('pwaInstall helpers', () => {
  it('detects Android, iOS, and Desktop user agents accurately', () => {
    assert.equal(
      detectInstallPlatform(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
      ),
      'android'
    );
    assert.equal(
      detectInstallPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
      ),
      'ios'
    );
    assert.equal(
      detectInstallPlatform(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      ),
      'desktop'
    );
  });

  it('detects standalone display mode and suppresses install button when installed', () => {
    assert.equal(isStandaloneDisplayMode(true, false), true);
    assert.equal(isStandaloneDisplayMode(false, true), true);
    assert.equal(isStandaloneDisplayMode(false, false), false);

    assert.equal(shouldShowInstallTrigger(true), false);
    assert.equal(shouldShowInstallTrigger(false), true);
  });

  it('resolves valid Android PWA shortcut query parameters and rejects unknown ones', () => {
    const allowed = ['dashboard', 'entries', 'machines', 'staffHr', 'scanner'] as const;
    assert.equal(resolveInitialSectionFromSearch('?section=entries', allowed), 'entries');
    assert.equal(resolveInitialSectionFromSearch('?foo=1&section=staffHr', allowed), 'staffHr');
    assert.equal(resolveInitialSectionFromSearch('?section=unknownTab', allowed), null);
    assert.equal(resolveInitialSectionFromSearch('', allowed), null);
  });
});
