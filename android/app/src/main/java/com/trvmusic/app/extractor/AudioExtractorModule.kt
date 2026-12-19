package com.trvmusic.app.extractor

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.view.WindowManager
import android.media.audiofx.DynamicsProcessing
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.grack.nanojson.JsonObject
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import org.schabi.newpipe.extractor.MediaFormat
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.downloader.Downloader
import org.schabi.newpipe.extractor.downloader.Request as NpRequest
import org.schabi.newpipe.extractor.downloader.Response as NpResponse
import org.schabi.newpipe.extractor.services.youtube.extractors.YoutubeStreamExtractor
import org.schabi.newpipe.extractor.services.youtube.linkHandler.YoutubeSearchQueryHandlerFactory
import org.schabi.newpipe.extractor.stream.AudioStream
import org.schabi.newpipe.extractor.stream.DeliveryMethod
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import org.schabi.newpipe.extractor.stream.StreamType
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Small bridge around NewPipeExtractor.
 *
 * JS only sends a free text query ("artist - title"). We resolve it through the
 * YouTube search extractor, prefer the original album audio over clean edits
 * and music videos, and return the best AAC/Opus audio-only stream.
 */
class AudioExtractorModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  init {
    VolumeKeyObserver.attach(reactContext)
  }

  private companion object {
    const val TAG = "TRVmusicExtractor"

    /** Results inspected per search query. */
    const val MAX_CANDIDATES_PER_QUERY = 10

    /** A same-artist upload may differ from the catalog length by this much. */
    const val MAX_DURATION_DIFF_SEC = 15L

    /** Hard cap on `StreamInfo` fetches so a resolution never hangs for ever. */
    const val MAX_STREAM_ATTEMPTS = 4

    /**
     * Same string NewPipe sends when a request has no user agent, and the one
     * ExoPlayer must repeat. A mismatch is what makes googlevideo answer 403.
     */
    const val PLAYBACK_USER_AGENT =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

    val discouragedTerms = listOf(
      "clean",
      "censored",
      "radio edit",
      "instrumental",
      "karaoke",
      "cover",
      "live",
      "remix"
    )

    val cleanTerms = listOf("clean", "censored", "radio edit")
  }

  private val executor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "TRVmusic-AudioExtractor").apply { isDaemon = true }
  }

  private val mainHandler = Handler(Looper.getMainLooper())

  @Volatile
  private var dynamics: DynamicsProcessing? = null

  @Volatile
  private var dynamicsSessionId: Int = -1

  @Volatile
  private var normalizationProfile: NormalizationProfile = NormalizationProfile.BALANCED

  @Volatile
  private var lastTargetGainDb: Float = 0f

  private val httpClient: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(20, TimeUnit.SECONDS)
    .readTimeout(30, TimeUnit.SECONDS)
    .writeTimeout(30, TimeUnit.SECONDS)
    .followRedirects(true)
    .build()

  @Volatile
  private var extractorReady = false

  override fun getName(): String = "AudioExtractorModule"

  /** Keeps the gesture screen touchable when the phone is locked and the display is on. */
  @ReactMethod
  fun setShowOverLockScreen(enabled: Boolean) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.runOnUiThread {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        activity.setShowWhenLocked(enabled)
        activity.setTurnScreenOn(enabled)
      } else {
        val flags =
          WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        if (enabled) {
          activity.window.addFlags(flags)
        } else {
          activity.window.clearFlags(flags)
        }
      }
    }
  }

  @ReactMethod
  fun getAudioStreamUrl(
    query: String,
    expectedArtist: String?,
    expectedTitle: String?,
    expectedDurationSec: Int,
    promise: Promise
  ) {
    executor.execute {
      try {
        ensureInitialised()
        val directUrl = query.trim()
        if (directUrl.startsWith("http://") || directUrl.startsWith("https://")) {
          Log.i(TAG, "Extrayendo audio directo: $directUrl")
          val extracted = extractAudioFromUrl(directUrl)
          promise.resolve(extracted.toMap(null, null))
          return@execute
        }

        val expectedDuration = expectedDurationSec.toLong().coerceAtLeast(0)
        val artist = expectedArtist?.trim().orEmpty()
        val title = expectedTitle?.trim().orEmpty()
        Log.i(TAG, "Resolviendo audio para: $query ($artist / ${expectedDuration}s)")

        var lastError: Throwable? = null
        var attempts = 0
        var primary: ExtractedAudio? = null
        var fallbackUrl: String? = null
        var fallbackExtension: String? = null

        // Album audio (YouTube Music songs) first: official videos are often
        // censored or padded with extra sound effects. The plain search is the
        // fallback when that shelf has nothing playable.
        val filters = listOf(
          listOf(YoutubeSearchQueryHandlerFactory.MUSIC_SONGS),
          emptyList()
        )

        for (candidateQuery in queryVariants(query)) {
          for (contentFilter in filters) {
            if (primary != null && fallbackUrl != null) break
            if (attempts >= MAX_STREAM_ATTEMPTS) break

            val videos = try {
              searchCandidates(
                candidateQuery,
                contentFilter,
                artist,
                title,
                expectedDuration
              )
            } catch (searchError: Throwable) {
              lastError = searchError
              Log.w(TAG, "Búsqueda fallida [$candidateQuery]", searchError)
              emptyList()
            }

            Log.i(TAG, "Consulta [$candidateQuery] filtro=$contentFilter → ${videos.size} candidatos")

            for (video in videos) {
              if (primary != null && fallbackUrl != null) break
              if (attempts >= MAX_STREAM_ATTEMPTS) break
              attempts++

              try {
                val extracted = extractAudio(video)
                if (primary == null) {
                  primary = extracted
                  Log.d(
                    "AudioExtractor",
                    "Elegido '${video.name}' canal='${video.uploaderName}' duracion=${video.duration} score=${candidateScore(video, title, expectedDuration)}"
                  )
                } else if (fallbackUrl == null && extracted.bestStreamUrl != null) {
                  fallbackUrl = extracted.bestStreamUrl
                  fallbackExtension = extracted.bestStreamExtension
                  Log.i(TAG, "Respaldo ${video.name} (${extracted.bestStreamExtension})")
                }
              } catch (streamError: Throwable) {
                lastError = streamError
                Log.w(TAG, "Candidato descartado: ${video.name}", streamError)
              }
            }
          }
        }

        val resolved = primary
          ?: throw lastError
            ?: IllegalStateException(
              if (artist.isNotEmpty() || title.isNotEmpty()) {
                "No se encontró un resultado del mismo artista y título para: $query"
              } else {
                "No se encontraron resultados para: $query"
              }
            )

        promise.resolve(resolved.toMap(fallbackUrl, fallbackExtension))
        return@execute
      } catch (error: Throwable) {
        Log.e(TAG, "No se pudo extraer el audio de: $query", error)
        promise.reject(
          "AUDIO_EXTRACTOR_ERROR",
          error.message ?: "No se pudo extraer el audio",
          error
        )
      }
    }
  }

  @ReactMethod
  fun searchYouTubeTracks(query: String, promise: Promise) {
    executor.execute {
      try {
        ensureInitialised()
        val term = query.trim()
        val results = Arguments.createArray()

        if (term.isNotEmpty()) {
          val searchExtractor = ServiceList.YouTube.getSearchExtractor(term)
          searchExtractor.fetchPage()

          for (item in searchExtractor.initialPage.items) {
            if (results.size() >= 20) break
            if (item !is StreamInfoItem) continue
            if (
              item.streamType == StreamType.LIVE_STREAM ||
              item.streamType == StreamType.AUDIO_LIVE_STREAM
            ) {
              continue
            }

            val url = item.url?.trim().orEmpty()
            val title = item.name?.trim().orEmpty()
            if (url.isEmpty() || title.isEmpty()) continue

            val videoId = youtubeVideoId(url)
            val id = if (videoId != null) "yt_$videoId" else "yt_${url.hashCode()}"

            results.pushMap(
              Arguments.createMap().apply {
                putString("id", id)
                putString("title", title)
                putString("artist", item.uploaderName?.takeIf { it.isNotBlank() } ?: "YouTube")
                putString("album", "YouTube")
                putDouble("duration", item.duration.toDouble())
                putString("artwork", item.thumbnails.lastOrNull()?.url ?: "")
                putString("youtubeUrl", url)
              }
            )
          }
        }

        promise.resolve(results)
      } catch (error: Throwable) {
        Log.e(TAG, "Búsqueda de YouTube fallida: $query", error)
        promise.reject(
          "YOUTUBE_SEARCH_ERROR",
          error.message ?: "No se pudo buscar en YouTube",
          error
        )
      }
    }
  }

  private fun youtubeVideoId(url: String): String? {
    val watch = Regex("[?&]v=([A-Za-z0-9_-]{6,})").find(url)?.groupValues?.getOrNull(1)
    if (!watch.isNullOrBlank()) {
      return watch
    }

    return Regex("youtu\\.be/([A-Za-z0-9_-]{6,})").find(url)?.groupValues?.getOrNull(1)
  }

  private fun searchCandidates(
    query: String,
    contentFilter: List<String>,
    expectedArtist: String,
    expectedTitle: String,
    durationSeconds: Long
  ): List<StreamInfoItem> {
    val searchExtractor = if (contentFilter.isEmpty()) {
      ServiceList.YouTube.getSearchExtractor(query)
    } else {
      ServiceList.YouTube.getSearchExtractor(query, contentFilter, "")
    }
    searchExtractor.fetchPage()

    val window = searchExtractor.initialPage.items
      .asSequence()
      .filterIsInstance<StreamInfoItem>()
      .filter { it.duration > 0 && it.streamType != StreamType.LIVE_STREAM }
      .take(MAX_CANDIDATES_PER_QUERY)
      .toList()

    return rankCandidates(window, query, expectedArtist, expectedTitle, durationSeconds)
  }

  /**
   * Drop clean / radio / cover copies unless the query itself asks for them.
   * Among what remains, prefer the auto-generated album upload ("- Topic")
   * whose length matches Deezer, and leave official music videos for later.
   * If nothing matches, the first result that is not a clean edit is enough.
   */
  private fun rankCandidates(
    window: List<StreamInfoItem>,
    query: String,
    expectedArtist: String,
    expectedTitle: String,
    durationSeconds: Long
  ): List<StreamInfoItem> {
    val sameArtist = if (expectedArtist.isBlank()) {
      window
    } else {
      window.filter { artistMatches(it, expectedArtist) }
    }

    if (sameArtist.isEmpty()) {
      return emptyList()
    }

    val sameTitle = if (expectedTitle.isBlank()) {
      sameArtist
    } else {
      sameArtist.filter { titleMatches(it.name.orEmpty(), expectedTitle) }
    }

    if (sameTitle.isEmpty()) {
      return emptyList()
    }

    val closeEnough = if (durationSeconds > 0) {
      sameTitle.filter { item ->
        item.duration <= 0 ||
          kotlin.math.abs(item.duration - durationSeconds) <= MAX_DURATION_DIFF_SEC
      }
    } else {
      sameTitle
    }

    // A duration miss is allowed only when no same-artist upload is close.
    val pool = closeEnough.ifEmpty { sameTitle }
    val preferred = pool.filter { !isDiscouragedTitle(it.name, query) }
    val ranked = preferred.ifEmpty { pool.filter { !isCleanTitle(it.name, query) } }

    return ranked
      .withIndex()
      .sortedWith(
        compareByDescending<IndexedValue<StreamInfoItem>> {
          candidateScore(it.value, expectedTitle, durationSeconds)
        }.thenBy { it.index }
      )
      .map { it.value }
  }

  private fun candidateScore(
    item: StreamInfoItem,
    expectedTitle: String,
    durationSeconds: Long
  ): Int {
    var score = 0
    val uploader = item.uploaderName.orEmpty()
    if (uploader.endsWith("- Topic", ignoreCase = true)) {
      score += 100
    }
    if (uploader.contains("VEVO", ignoreCase = true) || uploader.contains("official", ignoreCase = true)) {
      score += 40
    }
    if (isOfficialVideo(item.name)) {
      score -= 50
    }
    if (expectedTitle.isNotBlank()) {
      val title = normalizeForMatch(expectedTitle)
      val videoTitle = normalizeForMatch(item.name.orEmpty())
      if (title.isNotEmpty() && videoTitle.contains(title)) {
        score += 1000
      } else if (title.isNotEmpty()) {
        score += (titleMatchRatio(videoTitle, title) * 100).toInt()
      }
    }
    if (durationSeconds > 0 && item.duration > 0) {
      val delta = kotlin.math.abs(item.duration - durationSeconds)
      score += when {
        delta <= 5 -> 90
        delta <= 15 -> 40
        else -> 0
      }
    }
    return score
  }

  /**
   * The catalog artist must appear in the video title or the channel name.
   * Spaces and punctuation are ignored so "Celtas Cortos" matches "CeltasCortosVEVO".
   */
  private fun artistMatches(item: StreamInfoItem, expectedArtist: String): Boolean {
    val artist = normalizeText(expectedArtist)
    if (artist.isEmpty()) return true

    val haystack = normalizeText("${item.name.orEmpty()} ${item.uploaderName.orEmpty()}")
    val compactArtist = artist.replace(" ", "")
    val compactHaystack = haystack.replace(" ", "")
    if (compactArtist.length >= 2 && compactHaystack.contains(compactArtist)) {
      return true
    }

    val stopWords = setOf("the", "and", "y", "de", "la", "el", "los", "las", "del", "feat", "ft")
    val words = artist.split(" ").filter { it.length >= 2 && it !in stopWords }
    if (words.isEmpty()) {
      return haystack.contains(artist)
    }

    return words.all { word -> haystack.contains(word) || compactHaystack.contains(word) }
  }

  private fun normalizeText(text: String): String {
    val decomposed = java.text.Normalizer.normalize(text.lowercase(), java.text.Normalizer.Form.NFD)
    return decomposed
      .replace(Regex("\\p{M}+"), "")
      .replace(Regex("[^a-z0-9]+"), " ")
      .trim()
  }

  /**
   * Title comparison for Spanish and informal spellings.
   * "Ke mas nos da" and "Qué más nos da" both become "que mas nos da".
   */
  private fun normalizeForMatch(text: String): String {
    val withoutNoise = text
      .replace(Regex("\\([^)]*\\)"), " ")
      .replace(Regex("\\[[^\\]]*\\]"), " ")
    return normalizeText(withoutNoise)
      .split(" ")
      .filter { it.isNotEmpty() }
      .joinToString(" ") { word ->
        when (word) {
          "ke", "q" -> "que"
          else -> word
        }
      }
  }

  private fun titleWords(expectedTitle: String): List<String> {
    val words = normalizeForMatch(expectedTitle).split(" ").filter { it.length >= 2 }
    if (words.size <= 4) {
      return words
    }

    val connectors = setOf(
      "the", "and", "y", "de", "la", "el", "los", "las", "del", "en", "un", "una", "que", "con", "feat", "ft"
    )
    val significant = words.filter { it !in connectors }
    return significant.ifEmpty { words }
  }

  private fun titleMatchRatio(videoTitle: String, expectedTitle: String): Double {
    val words = titleWords(expectedTitle)
    if (words.isEmpty()) return 1.0
    val haystack = normalizeForMatch(videoTitle)
    val matched = words.count { word -> haystack.split(" ").contains(word) }
    return matched.toDouble() / words.size
  }

  private fun titleMatches(videoName: String, expectedTitle: String): Boolean {
    val expected = normalizeForMatch(expectedTitle)
    if (expected.isEmpty()) return true

    val videoTitle = normalizeForMatch(videoName)
    if (videoTitle.contains(expected)) return true

    val words = titleWords(expectedTitle)
    if (words.isEmpty()) return true
    if (titleMatchRatio(videoName, expectedTitle) < 0.70) return false

    val longest = words.maxOf { it.length }
    val distinctive = words.filter { it.length == longest || it.length >= 4 }
    val videoWords = videoTitle.split(" ").toSet()
    return distinctive.all { it in videoWords }
  }

  private fun isOfficialVideo(title: String): Boolean {
    val normalized = title.lowercase()
    return normalized.contains("official music video") ||
      normalized.contains("official video") ||
      normalized.contains("videoclip")
  }

  private fun isDiscouragedTitle(title: String, query: String): Boolean {
    return discouragedTerms.any { term ->
      titleHasTerm(title, term) && !titleHasTerm(query, term)
    }
  }

  private fun isCleanTitle(title: String, query: String): Boolean {
    return cleanTerms.any { term ->
      titleHasTerm(title, term) && !titleHasTerm(query, term)
    }
  }

  private fun titleHasTerm(text: String, term: String): Boolean {
    return Regex("\\b${Regex.escape(term)}\\b", RegexOption.IGNORE_CASE)
      .containsMatchIn(text)
  }

  @ReactMethod
  fun applyAudioNormalization(enabled: Boolean, targetGainDb: Float, promise: Promise) {
    executor.execute {
      try {
        lastTargetGainDb = targetGainDb
        if (!enabled) {
          normalizationProfile = NormalizationProfile.OFF
        }

        val appliedGain = resolvedInputGain(targetGainDb)
        val mode = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
          if (enabled) "volume" else "off"
        } else {
          val sessionId = resolvePlaybackSessionId()
          if (attachDynamics(sessionId, appliedGain)) {
            if (normalizationProfile == NormalizationProfile.OFF) "off" else "dynamics"
          } else if (enabled) {
            "volume"
          } else {
            releaseDynamics()
            "off"
          }
        }

        promise.resolve(
          Arguments.createMap().apply {
            putString("mode", mode)
            putDouble("gainDb", appliedGain.toDouble())
          }
        )
      } catch (error: Throwable) {
        Log.w(TAG, "Normalización no disponible, se usa el volumen del player", error)
        promise.resolve(
          Arguments.createMap().apply {
            putString("mode", if (enabled) "volume" else "off")
            putDouble("gainDb", 0.0)
          }
        )
      }
    }
  }

  /**
   * Switches the limiter profile while playback is running: off, balanced or loud.
   * The choice stays in memory even if nothing is playing yet, so the next
   * DynamicsProcessing instance starts with the same profile. Rapid taps only
   * keep the latest mode because the audio executor is single-threaded.
   */
  @ReactMethod
  fun setAudioNormalizationMode(mode: String) {
    val profile = NormalizationProfile.from(mode)
    normalizationProfile = profile
    executor.execute {
      try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return@execute
        if (normalizationProfile != profile) return@execute

        val sessionId =
          if (dynamicsSessionId > 0) dynamicsSessionId else resolvePlaybackSessionId()
        if (sessionId <= 0 && dynamics == null) {
          Log.i(TAG, "Perfil ${profile.id} guardado hasta que empiece la reproducción")
          return@execute
        }

        attachDynamics(sessionId, resolvedInputGain(lastTargetGainDb))
      } catch (error: Throwable) {
        Log.w(TAG, "No se pudo cambiar el perfil de audio a ${profile.id}", error)
      }
    }
  }

  /**
   * Progressive HTTP first. DASH/HLS manifests from YouTube often 403 inside
   * ExoPlayer when a plain file URL exists.
   */
  private fun playableAudio(info: StreamInfo): List<AudioStream> {
    return info.audioStreams.filter { stream ->
      stream.isUrl &&
        !stream.content.isNullOrBlank() &&
        stream.deliveryMethod == DeliveryMethod.PROGRESSIVE_HTTP
    }
  }

  private fun isOpus(stream: AudioStream): Boolean {
    val formatName = stream.format?.name.orEmpty()
    val codec = stream.codec.orEmpty()
    return stream.itag == 251 ||
      stream.format == MediaFormat.WEBMA_OPUS ||
      stream.format == MediaFormat.OPUS ||
      stream.format == MediaFormat.WEBMA ||
      formatName.contains("opus", ignoreCase = true) ||
      formatName.contains("webm", ignoreCase = true) ||
      codec.contains("opus", ignoreCase = true) ||
      codec.contains("webm", ignoreCase = true)
  }

  private fun isM4a(stream: AudioStream): Boolean {
    if (isOpus(stream)) return false
    val formatName = stream.format?.name.orEmpty()
    val codec = stream.codec.orEmpty()
    return stream.itag == 140 ||
      stream.format == MediaFormat.M4A ||
      formatName.contains("m4a", ignoreCase = true) ||
      codec.contains("mp4a", ignoreCase = true)
  }

  /** Opus/WebM first, then M4A/AAC. Highest bitrate wins inside each group. */
  private fun orderedAudio(streams: List<AudioStream>): List<AudioStream> {
    val opus = streams
      .filter { isOpus(it) }
      .sortedByDescending { bitrateOf(it) }
    val m4a = streams
      .filter { isM4a(it) }
      .sortedByDescending { bitrateOf(it) }
    val rest = streams
      .filter { !isOpus(it) && !isM4a(it) }
      .sortedByDescending { bitrateOf(it) }

    return (opus + m4a + rest).distinctBy { it.content }
  }

  private fun extractAudioFromUrl(url: String): ExtractedAudio {
    return extractedFrom(StreamInfo.getInfo(ServiceList.YouTube, url))
  }

  private fun extractAudio(video: StreamInfoItem): ExtractedAudio {
    val linkHandler = ServiceList.YouTube.streamLHFactory.fromUrl(video.url)
    val extractor = YoutubeStreamExtractor(ServiceList.YouTube, linkHandler)
    extractor.fetchPage()
    val info = StreamInfo.getInfo(extractor)
    return extractedFrom(info, readLoudnessDb(extractor))
  }

  private fun extractedFrom(info: StreamInfo, loudnessDb: Double? = null): ExtractedAudio {
    val ordered = orderedAudio(playableAudio(info))

    if (ordered.isEmpty()) {
      throw IllegalStateException("El video no tiene pistas de audio disponibles")
    }

    return ExtractedAudio(
      title = info.name,
      artist = info.uploaderName,
      duration = info.duration.toDouble(),
      thumbnail = info.thumbnails.maxByOrNull { it.height }?.url ?: "",
      loudnessDb = loudnessDb,
      streams = ordered
    )
  }

  private inner class ExtractedAudio(
    val title: String?,
    val artist: String?,
    val duration: Double,
    val thumbnail: String,
    val loudnessDb: Double?,
    val streams: List<AudioStream>
  ) {
    val bestStreamUrl: String?
      get() = streams.firstOrNull()?.content

    val bestStreamExtension: String
      get() = streams.firstOrNull()?.let { extensionOf(it) } ?: "webm"

    fun toMap(fallbackUrl: String?, fallbackExtension: String?): WritableMap {
      val urls = Arguments.createArray()
      val extensions = Arguments.createArray()
      val chosen = ArrayList<AudioStream>(2)

      streams.firstOrNull { isOpus(it) }?.let { chosen.add(it) }
      streams.firstOrNull { isM4a(it) }?.let { m4a ->
        if (chosen.none { it.content == m4a.content }) {
          chosen.add(m4a)
        }
      }
      if (chosen.isEmpty()) {
        chosen.add(streams.first())
      }

      for (stream in chosen) {
        if (urls.size() >= 3) break
        urls.pushString(stream.content)
        extensions.pushString(extensionOf(stream))
      }

      val primary = chosen.first()
      Log.i(
        TAG,
        "Audio principal ${extensionOf(primary)} itag=${primary.itag} codec=${primary.codec} ${bitrateOf(primary)} bps"
      )
      if (
        !fallbackUrl.isNullOrBlank() &&
        urls.size() < 3 &&
        (0 until urls.size()).none { urls.getString(it) == fallbackUrl }
      ) {
        urls.pushString(fallbackUrl)
        extensions.pushString(fallbackExtension ?: "webm")
      }

      return Arguments.createMap().apply {
        putString("streamUrl", primary.content)
        putArray("streamUrls", urls)
        putArray("streamExtensions", extensions)
        if (!fallbackUrl.isNullOrBlank()) {
          putString("fallbackUrl", fallbackUrl)
        } else {
          putNull("fallbackUrl")
        }
        putString("userAgent", PLAYBACK_USER_AGENT)
        putString("title", title)
        putString("artist", artist)
        putDouble("duration", duration)
        putString("extension", extensionOf(primary))
        putString("format", primary.format?.name ?: "")
        putString("codec", primary.codec ?: extensionOf(primary))
        putString("mimeType", primary.format?.mimeType ?: "")
        putInt("bitrate", bitrateOf(primary))
        putString("thumbnail", thumbnail)
        if (loudnessDb != null) {
          putDouble("loudnessDb", loudnessDb)
        } else {
          putNull("loudnessDb")
        }
      }
    }
  }

  /**
   * YouTube publishes loudness on the player response, not on [AudioStream].
   * `loudnessDb` is already relative to the streaming target. When only the
   * absolute perceptual value is present, convert it to that same scale
   * (`perceptual - (-14)`).
   */
  private fun readLoudnessDb(extractor: YoutubeStreamExtractor): Double? {
    return try {
      val field = YoutubeStreamExtractor::class.java.getDeclaredField("playerResponse")
      field.isAccessible = true
      val response = field.get(extractor) as? JsonObject ?: return null
      val audioConfig = response.getObject("playerConfig")?.getObject("audioConfig")
        ?: return null

      when {
        audioConfig.has("loudnessDb") -> audioConfig.getDouble("loudnessDb")
        audioConfig.has("perceptualLoudnessDb") ->
          audioConfig.getDouble("perceptualLoudnessDb") + 14.0
        else -> null
      }
    } catch (error: Throwable) {
      Log.w(TAG, "La pista no trae sonoridad", error)
      null
    }
  }

  private fun releaseDynamics() {
    val effect = dynamics
    dynamics = null
    dynamicsSessionId = -1
    if (effect == null) return

    mainHandler.post {
      try {
        effect.enabled = false
        effect.release()
      } catch (error: Throwable) {
        Log.w(TAG, "No se pudo liberar DynamicsProcessing", error)
      }
    }
  }

  /**
   * Ceiling limiter on the playback session. Multiband compression stays off so
   * kick and bass keep their attack. Session 0 is the global mix and several
   * OEMs reject it. DynamicsProcessing exists only from Android 9 / API 28.
   */
  private fun attachDynamics(sessionId: Int, targetGainDb: Float): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false

    val latch = CountDownLatch(1)
    val attached = AtomicInteger(0)
    val profile = normalizationProfile

    mainHandler.post {
      try {
        val existing = dynamics
        if (existing != null && dynamicsSessionId == sessionId) {
          applyProfile(existing, profile, targetGainDb)
          attached.set(1)
          return@post
        }

        existing?.run {
          try {
            enabled = false
            release()
          } catch (error: Throwable) {
            Log.w(TAG, "Efecto anterior no liberado", error)
          }
        }
        dynamics = null

        val config = buildDynamicsConfig(profile)
        val effect = DynamicsProcessing(0, sessionId, config)
        applyProfile(effect, profile, targetGainDb)
        dynamics = effect
        dynamicsSessionId = sessionId
        attached.set(1)
        Log.i(
          TAG,
          "DynamicsProcessing sesión $sessionId perfil ${profile.id} ganancia ${targetGainDb} dB"
        )
      } catch (error: Throwable) {
        Log.w(TAG, "DynamicsProcessing rechazado (sesión $sessionId)", error)
        dynamics = null
        dynamicsSessionId = -1
        attached.set(0)
      } finally {
        latch.countDown()
      }
    }

    latch.await(2, TimeUnit.SECONDS)
    return attached.get() == 1
  }

  private fun buildDynamicsConfig(profile: NormalizationProfile): DynamicsProcessing.Config {
    val builder = DynamicsProcessing.Config.Builder(
      DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION,
      2,
      false,
      0,
      false,
      0,
      false,
      0,
      true
    )
    val config = builder.build()

    for (channel in 0 until 2) {
      config.setLimiterByChannelIndex(channel, limiterFor(profile))
    }

    return config
  }

  private fun applyProfile(
    effect: DynamicsProcessing,
    profile: NormalizationProfile,
    targetGainDb: Float
  ) {
    effect.setInputGainAllChannelsTo(targetGainDb)
    for (channel in 0 until 2) {
      effect.setLimiterByChannelIndex(channel, limiterFor(profile))
    }
    effect.enabled = true
  }

  private fun limiterFor(profile: NormalizationProfile): DynamicsProcessing.Limiter {
    return DynamicsProcessing.Limiter(
      true,
      true,
      0,
      profile.attackMs,
      profile.releaseMs,
      profile.ratio,
      profile.thresholdDb,
      0f
    )
  }

  /**
   * Per-track loudness may still turn a hot master down. Positive makeup stays
   * inside the active profile so the limiter is never driven by +4 or +6 dB.
   */
  private fun resolvedInputGain(targetGainDb: Float): Float {
    val profile = normalizationProfile
    if (profile == NormalizationProfile.OFF) return 0f
    if (targetGainDb < 0f) return targetGainDb.coerceAtLeast(-10f)
    return profile.inputGainDb
  }

  private enum class NormalizationProfile(
    val id: String,
    val inputGainDb: Float,
    val thresholdDb: Float,
    val ratio: Float,
    val attackMs: Float,
    val releaseMs: Float
  ) {
    OFF("off", 0f, -0.5f, 10f, 5f, 70f),
    BALANCED("balanced", 1f, -1f, 10f, 5f, 70f),
    LOUD("loud", 3f, -1.5f, 12f, 5f, 80f);

    companion object {
      fun from(mode: String): NormalizationProfile {
        return entries.firstOrNull { it.id.equals(mode.trim(), ignoreCase = true) } ?: BALANCED
      }
    }
  }

  /**
   * Prefer the ExoPlayer session owned by Track Player. Session 0 is only a
   * last resort and is attempted by [attachDynamics] itself.
   */
  private fun resolvePlaybackSessionId(): Int {
    val latch = CountDownLatch(1)
    val session = AtomicInteger(0)
    var connection: ServiceConnection? = null

    val task = Runnable {
      try {
        val serviceClass = Class.forName(
          "com.doublesymmetry.trackplayer.service.MusicService"
        )
        val intent = Intent(reactApplicationContext, serviceClass)
        connection = object : ServiceConnection {
          override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            try {
              val service = binder?.javaClass?.getMethod("getService")?.invoke(binder)
              val found = findAudioSessionId(service, 0)
              if (found > 0) session.set(found)
            } catch (error: Throwable) {
              Log.w(TAG, "No se pudo leer audioSessionId", error)
            } finally {
              latch.countDown()
            }
          }

          override fun onServiceDisconnected(name: ComponentName?) = Unit
        }

        val bound = reactApplicationContext.bindService(
          intent,
          connection!!,
          Context.BIND_AUTO_CREATE
        )
        if (!bound) latch.countDown()
      } catch (error: Throwable) {
        Log.w(TAG, "Track Player no está enlazado", error)
        latch.countDown()
      }
    }

    if (Looper.myLooper() == Looper.getMainLooper()) {
      task.run()
    } else {
      mainHandler.post(task)
    }

    latch.await(2, TimeUnit.SECONDS)
    connection?.let { active ->
      mainHandler.post {
        try {
          reactApplicationContext.unbindService(active)
        } catch (error: Throwable) {
          Log.w(TAG, "unbindService", error)
        }
      }
    }

    return session.get()
  }

  private fun findAudioSessionId(root: Any?, depth: Int): Int {
    if (root == null || depth > 3) return 0

    val direct = root.javaClass.methods.firstOrNull { method ->
      method.name == "getAudioSessionId" && method.parameterTypes.isEmpty()
    }
    if (direct != null) {
      val value = direct.invoke(root) as? Int ?: 0
      if (value > 0) return value
    }

    var type: Class<*>? = root.javaClass
    while (type != null && type != Any::class.java) {
      for (field in type.declaredFields) {
        if (field.type.isPrimitive) continue
        field.isAccessible = true
        val value = try {
          field.get(root)
        } catch (_: Throwable) {
          null
        } ?: continue

        val name = value.javaClass.name
        if (
          name.contains("Player") ||
          name.contains("Exo") ||
          name.contains("Audio")
        ) {
          val nested = findAudioSessionId(value, depth + 1)
          if (nested > 0) return nested
        }
      }
      type = type.superclass
    }

    return 0
  }

  /**
   * "Ariana Grande - hate that i made you love me" → the raw query, the same
   * words without bracket noise ("feat.", "(Radio Edit)") and the reversed
   * form. A different phrasing often rescues a failed extraction.
   */
  private fun queryVariants(query: String): List<String> {
    val cleaned = query
      .replace(Regex("\\([^)]*\\)"), " ")
      .replace(Regex("\\[[^\\]]*]"), " ")
      .replace(Regex("(?i)\\b(feat|ft|featuring)\\b\\.?\\s+\\S+"), " ")
      .replace(Regex("\\s+"), " ")
      .trim()

    val reversed = if (query.contains(" - ")) {
      query.split(" - ", limit = 2).reversed().joinToString(" ")
    } else {
      null
    }

    return listOfNotNull(
      query,
      cleaned.takeIf { it.isNotBlank() && it != query },
      reversed
    ).distinct()
  }

  private fun bitrateOf(stream: AudioStream): Int =
    if (stream.averageBitrate > 0) stream.averageBitrate else stream.bitrate

  private fun extensionOf(stream: AudioStream): String {
    val suffix = stream.format?.suffix?.lowercase().orEmpty()
    if (suffix.isNotEmpty()) return suffix
    return if (isOpus(stream)) "webm" else "m4a"
  }

  private fun ensureInitialised() {
    if (extractorReady) return
    synchronized(this) {
      if (!extractorReady) {
        NewPipe.init(OkHttpDownloader(httpClient))
        extractorReady = true
      }
    }
  }

  /**
   * Minimal OkHttp backed NewPipe downloader. The extractor only needs GET/POST
   * with the headers it provides (user agent, accept language, cookies...).
   */
  private class OkHttpDownloader(
    private val client: OkHttpClient
  ) : Downloader() {

    override fun execute(request: NpRequest): NpResponse {
      val method = request.httpMethod().uppercase()
      val payload = request.dataToSend()
      val contentType = request.headers()["Content-Type"]?.firstOrNull()
        ?.toMediaTypeOrNull()

      val body = when {
        payload != null && payload.isNotEmpty() -> payload.toRequestBody(contentType)
        method == "POST" || method == "PUT" || method == "PATCH" ->
          ByteArray(0).toRequestBody(contentType)
        else -> null
      }

      val builder = okhttp3.Request.Builder()
        .url(request.url())
        .method(method, body)

      request.headers().forEach { (name, values) ->
        if (name.equals("User-Agent", ignoreCase = true)) {
          return@forEach
        }
        values.forEach { value -> builder.addHeader(name, value) }
      }
      builder.header("User-Agent", PLAYBACK_USER_AGENT)

      client.newCall(builder.build()).execute().use { response ->
        return NpResponse(
          response.code,
          response.message,
          response.headers.toMultimap(),
          response.body?.string() ?: "",
          response.request.url.toString()
        )
      }
    }
  }
}
