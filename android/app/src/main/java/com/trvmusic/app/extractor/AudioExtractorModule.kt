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
    const val MAX_CANDIDATES_PER_QUERY = 5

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
  fun getAudioStreamUrl(query: String, durationSeconds: Double, promise: Promise) {
    executor.execute {
      try {
        ensureInitialised()
        val directUrl = query.trim()
        if (directUrl.startsWith("http://") || directUrl.startsWith("https://")) {
          Log.i(TAG, "Extrayendo audio directo: $directUrl")
          val extracted = extractAudioFromUrl(directUrl)
          promise.resolve(extracted.toMap(null))
          return@execute
        }

        val expectedDuration = durationSeconds.toLong().coerceAtLeast(0)
        Log.i(TAG, "Resolviendo audio para: $query (${expectedDuration}s)")

        var lastError: Throwable? = null
        var attempts = 0
        var primary: ExtractedAudio? = null
        var fallbackUrl: String? = null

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
              searchCandidates(candidateQuery, contentFilter, expectedDuration)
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
                  Log.i(TAG, "OK ${video.name} (${attempts} intento/s)")
                } else if (fallbackUrl == null && extracted.bestM4aUrl != null) {
                  fallbackUrl = extracted.bestM4aUrl
                  Log.i(TAG, "Respaldo ${video.name}")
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
            ?: IllegalStateException("No se encontraron resultados para: $query")

        promise.resolve(resolved.toMap(fallbackUrl))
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

    return rankCandidates(window, query, durationSeconds)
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
    durationSeconds: Long
  ): List<StreamInfoItem> {
    val preferred = window.filter { !isDiscouragedTitle(it.name, query) }
    if (preferred.isNotEmpty()) {
      return preferred
        .withIndex()
        .sortedWith(
          compareByDescending<IndexedValue<StreamInfoItem>> {
            candidateScore(it.value, durationSeconds)
          }.thenBy { it.index }
        )
        .map { it.value }
    }

    return window.filter { !isCleanTitle(it.name, query) }
  }

  private fun candidateScore(item: StreamInfoItem, durationSeconds: Long): Int {
    var score = 0
    val uploader = item.uploaderName.orEmpty()
    if (uploader.endsWith("- Topic", ignoreCase = true)) {
      score += 100
    }
    if (isOfficialVideo(item.name)) {
      score -= 50
    }
    if (durationSeconds > 0) {
      val delta = kotlin.math.abs(item.duration - durationSeconds)
      score += when {
        delta <= 3 -> 80
        delta <= 8 -> 50
        delta <= 20 -> 20
        else -> 0
      }
    }
    return score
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
        val mode = if (!enabled) {
          releaseDynamics()
          "off"
        } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
          "volume"
        } else {
          val sessionId = resolvePlaybackSessionId()
          if (attachDynamics(sessionId, targetGainDb)) "dynamics" else "volume"
        }

        promise.resolve(
          Arguments.createMap().apply {
            putString("mode", mode)
            putDouble("gainDb", targetGainDb.toDouble())
          }
        )
      } catch (error: Throwable) {
        Log.w(TAG, "Normalización no disponible, se usa el volumen del player", error)
        promise.resolve(
          Arguments.createMap().apply {
            putString("mode", if (enabled) "volume" else "off")
            putDouble("gainDb", targetGainDb.toDouble())
          }
        )
      }
    }
  }

  /**
   * Progressive HTTP first. DASH/HLS manifests from YouTube often 403 inside
   * ExoPlayer when a plain file URL exists.
   */
  private fun playableAudio(info: StreamInfo): List<AudioStream> {
    val withUrl = info.audioStreams.filter { stream ->
      stream.isUrl && !stream.content.isNullOrBlank()
    }
    val progressive = withUrl.filter { it.deliveryMethod == DeliveryMethod.PROGRESSIVE_HTTP }
    return if (progressive.isNotEmpty()) progressive else withUrl
  }

  private fun isOpus(stream: AudioStream): Boolean {
    return stream.format == MediaFormat.WEBMA_OPUS ||
      stream.format == MediaFormat.OPUS ||
      stream.format == MediaFormat.WEBMA
  }

  /** AAC (.m4a) first, then Opus/WebM. Highest bitrate wins inside each group. */
  private fun orderedAudio(streams: List<AudioStream>): List<AudioStream> {
    val m4a = streams
      .filter { it.format == MediaFormat.M4A }
      .sortedByDescending { bitrateOf(it) }
    val opus = streams
      .filter { isOpus(it) }
      .sortedByDescending { bitrateOf(it) }
    val rest = streams
      .filter { it.format != MediaFormat.M4A && !isOpus(it) }
      .sortedByDescending { bitrateOf(it) }

    return (m4a + opus + rest).distinctBy { it.content }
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
    val bestM4aUrl: String?
      get() = streams.firstOrNull { it.format == MediaFormat.M4A }?.content

    fun toMap(fallbackUrl: String?): WritableMap {
      val urls = Arguments.createArray()
      val extensions = Arguments.createArray()
      val chosen = ArrayList<AudioStream>(2)

      streams.firstOrNull { it.format == MediaFormat.M4A }?.let { chosen.add(it) }
      streams.firstOrNull { stream ->
        stream.format == MediaFormat.WEBMA_OPUS ||
          stream.format == MediaFormat.OPUS ||
          stream.format == MediaFormat.WEBMA
      }?.let { opus ->
        if (chosen.none { it.content == opus.content }) {
          chosen.add(opus)
        }
      }
      if (chosen.isEmpty()) {
        chosen.add(streams.first())
      }

      for (stream in chosen) {
        if (urls.size() >= 3) break
        urls.pushString(stream.content)
        extensions.pushString(stream.format?.suffix ?: "m4a")
      }

      val primary = chosen.first()
      if (
        !fallbackUrl.isNullOrBlank() &&
        urls.size() < 3 &&
        (0 until urls.size()).none { urls.getString(it) == fallbackUrl }
      ) {
        urls.pushString(fallbackUrl)
        extensions.pushString("m4a")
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
        putString("extension", primary.format?.suffix ?: "m4a")
        putString("format", primary.format?.name ?: "")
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
   * Soft multiband compression plus a ceiling limiter, then the per-track
   * input gain. Session 0 is the global mix and several OEMs reject it.
   */
  private fun attachDynamics(sessionId: Int, targetGainDb: Float): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false

    val latch = CountDownLatch(1)
    val attached = AtomicInteger(0)

    mainHandler.post {
      try {
        val existing = dynamics
        if (existing != null && dynamicsSessionId == sessionId) {
          existing.setInputGainAllChannelsTo(targetGainDb)
          existing.enabled = true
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

        val config = buildDynamicsConfig()
        val effect = DynamicsProcessing(0, sessionId, config)
        effect.setInputGainAllChannelsTo(targetGainDb)
        effect.enabled = true
        dynamics = effect
        dynamicsSessionId = sessionId
        attached.set(1)
        Log.i(TAG, "DynamicsProcessing en sesión $sessionId, ganancia ${targetGainDb} dB")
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

  private fun buildDynamicsConfig(): DynamicsProcessing.Config {
    val builder = DynamicsProcessing.Config.Builder(
      DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION,
      2,
      false,
      0,
      true,
      3,
      false,
      0,
      true
    )
    val config = builder.build()

    for (channel in 0 until 2) {
      val bands = arrayOf(
        DynamicsBand(200f, -22f, 1.6f, 6f, 1.5f),
        DynamicsBand(2000f, -18f, 2f, 8f, 0f),
        DynamicsBand(16000f, -16f, 2.2f, 6f, 0f)
      )

      bands.forEachIndexed { index, band ->
        val mbc = config.getMbcBandByChannelIndex(channel, index)
        mbc.isEnabled = true
        mbc.cutoffFrequency = band.cutoffHz
        mbc.attackTime = 15f
        mbc.releaseTime = 140f
        mbc.ratio = band.ratio
        mbc.threshold = band.thresholdDb
        mbc.kneeWidth = band.kneeDb
        mbc.noiseGateThreshold = -80f
        mbc.expanderRatio = 1f
        mbc.preGain = 0f
        mbc.postGain = band.postGainDb
        config.setMbcBandByChannelIndex(channel, index, mbc)
      }

      val limiter = config.getLimiterByChannelIndex(channel)
      limiter.isEnabled = true
      limiter.attackTime = 1f
      limiter.releaseTime = 60f
      limiter.ratio = 20f
      limiter.threshold = -1f
      limiter.postGain = 0f
      config.setLimiterByChannelIndex(channel, limiter)
    }

    return config
  }

  private data class DynamicsBand(
    val cutoffHz: Float,
    val thresholdDb: Float,
    val ratio: Float,
    val kneeDb: Float,
    val postGainDb: Float
  )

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
