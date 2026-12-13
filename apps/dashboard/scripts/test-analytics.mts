/**
 * Player analytics: when a view starts and what is sent before it.
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';

/* ─── Minimal browser environment ─────────────────────────── */

type Sent = { via: 'fetch' | 'beacon'; events: Array<Record<string, unknown>> };
const sent: Sent[] = [];

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

const windowTarget = new EventTarget();
const documentTarget = new EventTarget();
const g = globalThis as Record<string, unknown>;
g.window = Object.assign(windowTarget, {
  setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
  sessionStorage: new MemoryStorage(),
  localStorage: new MemoryStorage(),
});
g.document = Object.assign(documentTarget, { referrer: '', visibilityState: 'visible' });
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    sendBeacon: (_url: string, body: Blob) => {
      void body.text().then((text) => sent.push({ via: 'beacon', events: JSON.parse(text).events }));
      return true;
    },
  },
});
g.fetch = async (_url: string, init: { body: string }) => {
  sent.push({ via: 'fetch', events: JSON.parse(init.body).events });
  return new Response('{}');
};

const { PlayerAnalytics } = await import('../src/lib/analytics.ts');

/** Just enough of an HTMLVideoElement for the analytics client. */
class FakeVideo extends EventTarget {
  currentTime = 0;
  duration = 120;
  paused = true;
  seeking = false;
  ended = false;
  error = null;

  seekTo(t: number) {
    this.seeking = true;
    this.currentTime = t;
    this.dispatchEvent(new Event('seeking'));
    this.seeking = false;
    this.dispatchEvent(new Event('timeupdate'));
    this.dispatchEvent(new Event('seeked'));
  }
  play() {
    this.paused = false;
    this.dispatchEvent(new Event('play'));
    this.dispatchEvent(new Event('playing'));
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
  /** Advance the media clock in 250 ms steps, as `timeupdate` does. */
  advance(seconds: number) {
    for (let i = 0; i < seconds * 4; i++) {
      this.currentTime += 0.25;
      this.dispatchEvent(new Event('timeupdate'));
    }
  }
}

async function settle() {
  await new Promise((r) => setTimeout(r, 5));
}

function allEvents() {
  return sent.flatMap((s) => s.events);
}

for (const playerType of ['watch', 'embed'] as const) {
  test(`${playerType}: opening a ?t= link and leaving without playing sends nothing`, async () => {
    sent.length = 0;
    const video = new FakeVideo();
    const analytics = new PlayerAnalytics({ playbackId: `pb-${playerType}-1`, playerType });
    const detach = analytics.attachToVideo(video as unknown as HTMLVideoElement, () => 720);

    // The player restores the start offset, then the quality level settles.
    video.seekTo(110);
    analytics.trackQualityChange(1080, video as unknown as HTMLVideoElement);
    windowTarget.dispatchEvent(new Event('pagehide'));
    detach();
    await settle();

    assert.deepEqual(allEvents(), []);
  });

  test(`${playerType}: a view starts after one second played from the offset`, async () => {
    sent.length = 0;
    const video = new FakeVideo();
    const analytics = new PlayerAnalytics({ playbackId: `pb-${playerType}-2`, playerType });
    const detach = analytics.attachToVideo(video as unknown as HTMLVideoElement, () => 720);

    video.seekTo(8);
    video.play();
    video.advance(0.5);
    await settle();
    assert.equal(allEvents().length, 0, 'half a second is not a view yet');

    video.advance(0.75);
    await settle();
    const starts = allEvents().filter((e) => e.type === 'view_start');
    assert.equal(starts.length, 1);
    assert.equal(starts[0].currentTime, 9);
    assert.equal(starts[0].playerType, playerType);

    // After the start, seeks and pauses are reported as usual.
    video.seekTo(30);
    video.pause();
    detach();
    await settle();
    const types = allEvents().map((e) => e.type);
    assert.ok(types.includes('seek'));
    assert.ok(types.includes('pause'));
    assert.ok(!allEvents().some((e) => e.type === 'seek' && e.currentTime === 8), 'the initial offset seek is never sent');
  });

  test(`${playerType}: seeking forward while playing does not count as playback`, async () => {
    sent.length = 0;
    const video = new FakeVideo();
    const analytics = new PlayerAnalytics({ playbackId: `pb-${playerType}-3`, playerType });
    const detach = analytics.attachToVideo(video as unknown as HTMLVideoElement, () => 720);

    video.play();
    video.advance(0.5);
    // A jump through the scrubber (timeupdate fires with the new position).
    video.currentTime = 100;
    video.dispatchEvent(new Event('timeupdate'));
    await settle();
    assert.equal(allEvents().length, 0);

    video.advance(0.75);
    await settle();
    assert.equal(allEvents().filter((e) => e.type === 'view_start').length, 1);
    detach();
  });

  test(`${playerType}: an error before playback is reported without a position`, async () => {
    sent.length = 0;
    const video = new FakeVideo();
    const analytics = new PlayerAnalytics({ playbackId: `pb-${playerType}-4`, playerType });
    const detach = analytics.attachToVideo(video as unknown as HTMLVideoElement, () => undefined);

    video.seekTo(100);
    analytics.trackError('manifestLoadError', video as unknown as HTMLVideoElement);
    detach();
    await settle();
    const events = allEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'error');
    assert.equal(events[0].currentTime, undefined);
  });
}
