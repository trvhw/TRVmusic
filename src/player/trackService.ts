import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  Event,
  RepeatMode,
} from 'react-native-track-player';
import { DeviceEventEmitter } from 'react-native';

const PLAYER_OPTIONS = {
  // Keep a small buffer: streams come from temporary YouTube URLs and we want
  // playback to start as fast as possible.
  minBuffer: 15,
  maxBuffer: 50,
  playBuffer: 2.5,
  backBuffer: 15,
  autoHandleInterruptions: true,
} as const;

let setupPromise: Promise<void> | null = null;

async function configurePlayer(): Promise<void> {
  await TrackPlayer.updateOptions({
    android: {
      // Music keeps playing when the app is removed from the recents list.
      appKilledPlaybackBehavior: AppKilledPlaybackBehavior.ContinuePlayback,
      alwaysPauseOnInterruption: true,
    },
    capabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SeekTo,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
    ],
    notificationCapabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
    ],
    compactCapabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
    ],
    progressUpdateEventInterval: 1,
  });

  await TrackPlayer.setRepeatMode(RepeatMode.Off);
}

/**
 * Idempotent player bootstrapping. `setupPlayer` throws if called twice, so we
 * memoise the promise and treat "already initialised" as success (fast refresh
 * keeps the native player alive between reloads).
 */
export function setupPlayer(): Promise<void> {
  if (!setupPromise) {
    setupPromise = (async () => {
      try {
        await TrackPlayer.setupPlayer(PLAYER_OPTIONS);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error ?? '');

        if (!/already|initiali[sz]ed/i.test(message)) {
          throw error;
        }
      }

      await configurePlayer();
    })().catch((error) => {
      setupPromise = null;
      throw error;
    });
  }

  return setupPromise;
}

type VolumeSkipHandler = (direction: 'next' | 'previous') => void;

let volumeSkipHandler: VolumeSkipHandler | null = null;

/** The visible player uses the full queue. The headless service is the fallback. */
export function setVolumeSkipHandler(handler: VolumeSkipHandler | null): void {
  volumeSkipHandler = handler;
}

function onVolumeSkip(direction: string): void {
  if (direction !== 'next' && direction !== 'previous') {
    return;
  }

  if (volumeSkipHandler) {
    volumeSkipHandler(direction);
    return;
  }

  if (direction === 'next') {
    void skipToNextIfPossible();
    return;
  }

  void previousOrRestart();
}

async function skipToNextIfPossible(): Promise<void> {
  const [queue, activeIndex] = await Promise.all([
    TrackPlayer.getQueue(),
    TrackPlayer.getActiveTrackIndex(),
  ]);

  if (typeof activeIndex === 'number' && activeIndex + 1 < queue.length) {
    await TrackPlayer.skipToNext();
  }
}

async function previousOrRestart(): Promise<void> {
  const progress = await TrackPlayer.getProgress();

  if (progress.position > 3) {
    await TrackPlayer.seekTo(0);
    return;
  }

  const activeIndex = await TrackPlayer.getActiveTrackIndex();

  if (typeof activeIndex === 'number' && activeIndex > 0) {
    await TrackPlayer.skipToPrevious();
    return;
  }

  await TrackPlayer.seekTo(0);
}

/**
 * Playback service: runs headless when the UI is killed, so the notification
 * and the lock screen keep controlling the player.
 */
export async function playbackService(): Promise<void> {
  DeviceEventEmitter.addListener('TRVmusicVolumeSkip', (direction: string) => {
    onVolumeSkip(direction);
  });

  TrackPlayer.addEventListener(Event.RemotePlay, () => TrackPlayer.play());
  TrackPlayer.addEventListener(Event.RemotePause, () => TrackPlayer.pause());
  TrackPlayer.addEventListener(Event.RemoteStop, () => TrackPlayer.stop());
  TrackPlayer.addEventListener(Event.RemoteSeek, (event) =>
    TrackPlayer.seekTo(event.position)
  );
  TrackPlayer.addEventListener(Event.RemoteNext, () =>
    skipToNextIfPossible().catch(() => undefined)
  );
  TrackPlayer.addEventListener(Event.RemotePrevious, () =>
    previousOrRestart().catch(() => undefined)
  );
}
