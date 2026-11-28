/**
 * Sleep-aware monotonic timeline.
 *
 * Every timer in FLIP measures time against this timeline rather than by
 * counting ticks. It is anchored to the wall clock at start-up (so values are
 * epoch-like and survive serialisation across restarts) but advances with the
 * monotonic clock (`performance.now()`), which is immune to NTP slews and
 * manual clock changes.
 *
 * Some platforms (Linux CLOCK_MONOTONIC under WebKitGTK, for example) stop the
 * monotonic clock while the machine is suspended. A countdown must still
 * finish on time after a laptop wakes up, so whenever the wall clock advances
 * noticeably further than the monotonic clock between two samples, the
 * difference is treated as suspended time and folded into the timeline.
 * Backwards wall-clock jumps are ignored.
 */
export interface Timeline {
  /** Current timeline time in milliseconds (epoch-like). */
  now(): number;
  /** Convert a timeline timestamp into a wall-clock epoch timestamp. */
  toWall(t: number): number;
}

export interface TimelineOptions {
  wall?: () => number;
  mono?: () => number;
  /** Minimum unexplained wall-clock gain treated as a suspension. */
  suspendThresholdMs?: number;
}

export function createTimeline(options: TimelineOptions = {}): Timeline {
  const wall = options.wall ?? (() => Date.now());
  const mono = options.mono ?? (() => performance.now());
  const threshold = options.suspendThresholdMs ?? 1500;

  const baseWall = wall();
  const baseMono = mono();
  let suspended = 0;
  let lastWall = baseWall;
  let lastMono = baseMono;

  function now(): number {
    const w = wall();
    const m = mono();
    const gap = w - lastWall - (m - lastMono);
    if (gap > threshold) suspended += gap;
    lastWall = w;
    lastMono = m;
    return baseWall + (m - baseMono) + suspended;
  }

  return {
    now,
    toWall(t: number) {
      return wall() + (t - now());
    },
  };
}

export const timeline: Timeline = createTimeline();
