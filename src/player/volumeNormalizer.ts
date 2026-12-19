/** Streaming-style target. YouTube's loudnessDb is already relative to this. */
export const TARGET_LOUDNESS_DB = -14;

/** Keep makeup gain inside a range that will not clip or bury a track. */
const MIN_GAIN_DB = -10;
const MAX_GAIN_DB = 1.5;

/**
 * Compensation for one track.
 *
 * `loudnessDb` follows the YouTube convention: +5 means the recording is 5 dB
 * hotter than the target, so the player should apply -5 dB. Missing metadata
 * returns 0 dB and leaves the native compressor/limiter to even the signal.
 */
export function calculateNormalizedGain(loudnessDb?: number | null): number {
  if (loudnessDb == null || !Number.isFinite(loudnessDb)) {
    return 0;
  }

  const gainDb = -loudnessDb;

  return Math.min(MAX_GAIN_DB, Math.max(MIN_GAIN_DB, gainDb));
}

/**
 * ExoPlayer's volume is linear and capped at 1, so this fallback can only
 * attenuate. Boosting quiet tracks needs DynamicsProcessing.
 */
export function gainDbToPlayerVolume(gainDb: number): number {
  if (!Number.isFinite(gainDb) || gainDb >= 0) {
    return 1;
  }

  return Math.min(1, Math.max(0, Math.pow(10, gainDb / 20)));
}
