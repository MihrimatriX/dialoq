export interface BucketOptions {
  /** Messages accepted in one burst. */
  capacity: number;
  /** Messages regained per second. */
  refillPerSec: number;
}

/** Token bucket: allows short bursts but caps the sustained message rate. */
export function createBucket({ capacity, refillPerSec }: BucketOptions) {
  let tokens = capacity;
  let updatedAt = Date.now();

  return {
    take(): boolean {
      const now = Date.now();
      tokens = Math.min(capacity, tokens + ((now - updatedAt) / 1000) * refillPerSec);
      updatedAt = now;
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
  };
}

export type RateLimits = Record<"actions" | "signals" | "roomCreation", BucketOptions>;

export const DEFAULT_RATE_LIMITS: RateLimits = {
  /** Everything a person triggers by tapping. */
  actions: { capacity: 40, refillPerSec: 5 },
  /** Offers, answers and ICE candidates; a speaker talks to the whole room at once. */
  signals: { capacity: 1000, refillPerSec: 200 },
  /** New rooms are pushed to every connected client. */
  roomCreation: { capacity: 5, refillPerSec: 0.1 },
};
