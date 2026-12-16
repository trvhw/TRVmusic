/** An artist returned by search, enough to open their discography. */
export interface ArtistSummary {
  id: string;
  name: string;
  picture: string;
  albumCount: number;
  fanCount: number;
}

/** An album (or EP / single) inside an artist's discography. */
export interface AlbumSummary {
  id: string;
  title: string;
  cover: string;
  releaseDate: string;
  recordType: string;
  trackCount?: number;
  fanCount?: number;
  /** True when this edition contains explicit tracks. */
  explicit?: boolean;
}

/** Worldwide chart versus a Spain-focused playlist for the same genre. */
export type CategoryRegion = 'international' | 'spain';

/** A genre tile on the Explore tab. */
export interface MusicCategory {
  id: string;
  title: string;
  query: string;
  genreId?: number;
  internationalQuery: string;
  spainQuery: string;
}

/** Album metadata plus the tracks needed to play one of them. */
export interface AlbumDetails extends AlbumSummary {
  artist: string;
  tracks: Track[];
}

/** Metadata coming from Deezer (or from local storage). */
export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  artwork: string;
  /** True when Deezer marks the track with explicit lyrics. */
  explicit: boolean;
  /** Direct YouTube watch URL, when the track came from an unreleased search. */
  youtubeUrl?: string;
}

/** A track that has been downloaded and can be played without internet. */
export interface DownloadEntry extends Track {
  localUri: string;
  extension: string;
  fileSize: number;
  createdAt: number;
  /** Relative loudness from the source, when it was known at download time. */
  loudnessDb: number | null;
}

/** A user-created list of tracks ("playlist"). */
export interface Playlist {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  trackCount: number;
}

/** How a playlist is turned into a playback queue. */
export type PlayMode = 'sequential' | 'shuffle';

/** Result of the Kotlin AudioExtractorModule.getAudioStreamUrl call. */
export interface ResolvedAudio {
  streamUrl: string;
  /** Ordered backups. The first entry matches `streamUrl`. */
  streamUrls?: string[];
  /** Suffix of each entry in `streamUrls` (`m4a`, `webm`, ...). */
  streamExtensions?: string[];
  /** Best progressive AAC URL from a second YouTube result. */
  fallbackUrl?: string | null;
  /** User-Agent the extractor used. ExoPlayer must send the same one. */
  userAgent?: string;
  duration: number;
  title: string;
  artist?: string;
  extension?: string;
  bitrate?: number;
  thumbnail?: string;
  /**
   * Relative loudness in dB. Positive means the track is hotter than the
   * streaming target; null when the source did not publish it.
   */
  loudnessDb?: number | null;
}

export interface NormalizationResult {
  mode: 'dynamics' | 'volume' | 'off';
  gainDb: number;
}

export type TabKey = 'home' | 'search' | 'explore' | 'library';
