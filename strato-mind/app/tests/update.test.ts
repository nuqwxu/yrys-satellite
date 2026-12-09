import { describe, expect, it } from 'vitest';
import { parseRelease } from '../src/lib/update';

describe('update check', () => {
  it('reads build number and APK url from the release', () => {
    expect(parseRelease({ body: 'build: 42\n\nАвтосборка', assets: [{ name: 'strato-mind.apk', browser_download_url: 'https://x/strato-mind.apk' }] }))
      .toEqual({ build: 42, url: 'https://x/strato-mind.apk' });
  });
  it('ignores releases without a build number or APK', () => {
    expect(parseRelease({ body: 'old notes', assets: [{ name: 'strato-mind.apk', browser_download_url: 'u' }] })).toBeNull();
    expect(parseRelease({ body: 'build: 3', assets: [] })).toBeNull();
    expect(parseRelease(null)).toBeNull();
  });
});
