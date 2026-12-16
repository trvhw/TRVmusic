package com.trvmusic.app.extractor

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.ServiceConnection
import android.media.AudioManager
import android.media.VolumeProvider
import android.media.session.MediaSession
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.KeyEvent
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.lang.reflect.Modifier
import java.util.ArrayDeque
import java.util.IdentityHashMap

/**
 * Long-press on the volume keys skips tracks while music is playing.
 * A short press still changes the volume by one step.
 *
 * The hold is read from the media session, which keeps receiving the keys with
 * the screen off and when the stream is already at its limit. The activity and
 * the volume broadcast stay as fallbacks.
 */
object VolumeKeyObserver {
  private const val TAG = "TRVmusicVolumeKeys"
  private const val EVENT_NAME = "TRVmusicVolumeSkip"
  private const val HOLD_MS = 600L
  private const val GAP_MS = 1100L
  private const val EMIT_GAP_MS = 900L
  private const val MUSIC_SERVICE = "com.doublesymmetry.trackplayer.service.MusicService"

  private val mainHandler = Handler(Looper.getMainLooper())

  @Volatile
  private var reactContext: ReactApplicationContext? = null

  @Volatile
  private var registered = false

  @Volatile
  private var suppressBroadcasts = false

  @Volatile
  private var activitySawRepeat = false

  @Volatile
  private var remoteAttached = false

  private var watching = false
  private var binding = false
  private var musicService: Any? = null
  private var attachedSession: MediaSession? = null
  private var remoteProvider: VolumeProvider? = null

  private var gestureStartAt = 0L
  private var lastChangeAt = 0L
  private var gestureStartVolume = -1
  private var gestureDirection = 0
  private var skipped = false

  private var keyDownAt = 0L
  private var keyCode = -1
  private var keyStartVolume = -1
  private var keySkipped = false

  private var remoteDir = 0
  private var remoteStart = 0L
  private var remoteLast = 0L
  private var remoteStartVolume = -1
  private var remoteSkipped = false

  private var lastPolledVolume = -1
  private var lastEmitAt = 0L
  private var polling = false

  fun attach(context: ReactApplicationContext) {
    reactContext = context
    if (!registered) {
      val filter = IntentFilter("android.media.VOLUME_CHANGED_ACTION")
      val appContext = context.applicationContext
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        appContext.registerReceiver(volumeReceiver, filter, Context.RECEIVER_EXPORTED)
      } else {
        appContext.registerReceiver(volumeReceiver, filter)
      }
      registered = true
    }

    if (!watching) {
      watching = true
      mainHandler.post(watch)
    }
    if (!polling) {
      polling = true
      mainHandler.post(poll)
    }
  }

  /**
   * @return true when the activity should consume the key (a hold that already
   * skipped, so the system must not keep changing the volume).
   */
  fun onActivityKey(activity: Context, event: KeyEvent): Boolean {
    val code = event.keyCode
    if (code != KeyEvent.KEYCODE_VOLUME_UP && code != KeyEvent.KEYCODE_VOLUME_DOWN) {
      return false
    }

    val audio = activity.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
    if (!isOurMusicPlaying(audio)) return false

    when (event.action) {
      KeyEvent.ACTION_DOWN -> {
        if (event.repeatCount == 0) {
          keyDownAt = SystemClock.uptimeMillis()
          keyCode = code
          keyStartVolume = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
          keySkipped = false
          activitySawRepeat = false
          return false
        }

        activitySawRepeat = true
        if (
          keyCode == code &&
          !keySkipped &&
          SystemClock.uptimeMillis() - keyDownAt >= HOLD_MS
        ) {
          keySkipped = true
          setVolume(audio, keyStartVolume, showUi = false)
          emit(if (code == KeyEvent.KEYCODE_VOLUME_UP) "next" else "previous")
        }
        return keySkipped
      }

      KeyEvent.ACTION_UP -> {
        val consumed = keySkipped
        keySkipped = false
        keyCode = -1
        mainHandler.postDelayed({ activitySawRepeat = false }, 250)
        return consumed
      }
    }

    return false
  }

  private val watch = object : Runnable {
    override fun run() {
      val app = reactContext?.applicationContext
      if (app != null) {
        if (musicService == null && !binding) {
          binding = true
          val intent = Intent().setClassName(app, MUSIC_SERVICE)
          val bound = try {
            app.bindService(intent, connection, 0)
          } catch (error: Throwable) {
            Log.w(TAG, "No se pudo enlazar el reproductor", error)
            false
          }
          if (!bound) binding = false
        } else if (musicService != null) {
          tryAttach(app)
        }
      }
      mainHandler.postDelayed(this, 2000)
    }
  }

  private val connection = object : ServiceConnection {
    override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
      binding = false
      val binder = service ?: return
      musicService = try {
        binder.javaClass.getField("service").get(binder)
      } catch (error: Throwable) {
        Log.w(TAG, "No se pudo leer el servicio de audio", error)
        null
      }
      val app = reactContext?.applicationContext ?: return
      tryAttach(app)
    }

    override fun onServiceDisconnected(name: ComponentName?) {
      binding = false
      musicService = null
      attachedSession = null
      remoteProvider = null
      remoteAttached = false
    }
  }

  private fun tryAttach(app: Context) {
    val service = musicService ?: return
    val player = try {
      val field = service.javaClass.getDeclaredField("player")
      field.isAccessible = true
      field.get(service)
    } catch (error: Throwable) {
      Log.w(TAG, "No se pudo leer el reproductor", error)
      null
    } ?: return

    val session = findFrameworkSession(player) ?: return
    val audio = app.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
    val current = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
    val provider = object : VolumeProvider(VOLUME_CONTROL_RELATIVE, max, current) {
      override fun onAdjustVolume(direction: Int) {
        mainHandler.post { onRemoteAdjust(direction) }
      }
    }

    try {
      session.setPlaybackToRemote(provider)
      attachedSession = session
      remoteProvider = provider
      remoteAttached = true
      Log.i(TAG, "Volumen del reproductor enlazado")
    } catch (error: Throwable) {
      Log.w(TAG, "No se pudo enlazar el volumen del reproductor", error)
    }
  }

  private fun onRemoteAdjust(direction: Int) {
    if (direction == 0) return
    val app = reactContext?.applicationContext ?: return
    val audio = app.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    val now = SystemClock.uptimeMillis()

    if (direction != remoteDir || now - remoteLast > GAP_MS) {
      remoteDir = direction
      remoteStart = now
      remoteLast = now
      remoteSkipped = false
      remoteStartVolume = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
      val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
      val stepped = (remoteStartVolume + direction).coerceIn(0, max)
      if (stepped != remoteStartVolume) {
        setVolume(audio, stepped, showUi = true)
      }
      return
    }

    remoteLast = now
    if (!remoteSkipped && now - remoteStart >= HOLD_MS) {
      remoteSkipped = true
      setVolume(audio, remoteStartVolume, showUi = false)
      emit(if (direction > 0) "next" else "previous")
    }
  }

  private fun findFrameworkSession(root: Any): MediaSession? {
    val seen = IdentityHashMap<Any, Boolean>()
    val queue = ArrayDeque<Pair<Any, Int>>()
    queue.add(root to 0)
    var visited = 0

    while (queue.isNotEmpty() && visited < 250) {
      val (obj, depth) = queue.removeFirst()
      if (depth > 5 || seen.containsKey(obj)) continue
      seen[obj] = true
      visited++

      if (obj is MediaSession) return obj
      val getter = obj.javaClass.methods.firstOrNull { method ->
        method.name == "getMediaSession" && method.parameterTypes.isEmpty()
      }
      if (getter != null) {
        val raw = try {
          getter.invoke(obj)
        } catch (_: Throwable) {
          null
        }
        if (raw is MediaSession) return raw
      }

      if (depth == 5) continue
      var type: Class<*>? = obj.javaClass
      while (type != null && type != Any::class.java) {
        for (field in type.declaredFields) {
          if (field.type.isPrimitive || field.type == String::class.java) continue
          if (Modifier.isStatic(field.modifiers)) continue
          field.isAccessible = true
          val value = try {
            field.get(obj)
          } catch (_: Throwable) {
            null
          } ?: continue
          queue.add(value to depth + 1)
        }
        type = type.superclass
      }
    }

    Log.w(TAG, "No hay sesión de medios en ${root.javaClass.name}")
    return null
  }

  private val volumeReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (suppressBroadcasts || activitySawRepeat) return
      if (intent.action != "android.media.VOLUME_CHANGED_ACTION") return

      val stream = intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_TYPE", -1)
      if (stream != AudioManager.STREAM_MUSIC) return

      val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
      if (!isOurMusicPlaying(audio)) return

      val current = intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_VALUE", -1)
      val previous = intent.getIntExtra("android.media.EXTRA_PREV_VOLUME_STREAM_VALUE", -1)
      if (current < 0 || previous < 0 || current == previous) return

      noteVolumeChange(audio, previous, current)
    }
  }

  private val poll = object : Runnable {
    override fun run() {
      val app = reactContext?.applicationContext
      if (app != null && !suppressBroadcasts && !activitySawRepeat) {
        val audio = app.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        if (audio != null && isOurMusicPlaying(audio)) {
          val current = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
          val previous = lastPolledVolume
          if (previous >= 0 && previous != current) {
            noteVolumeChange(audio, previous, current)
          }
          if (!suppressBroadcasts) {
            lastPolledVolume = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
          }
        } else {
          lastPolledVolume = -1
        }
      }
      mainHandler.postDelayed(this, 120)
    }
  }

  private fun noteVolumeChange(audio: AudioManager, previous: Int, current: Int) {
    if (previous == current) return

    val now = SystemClock.uptimeMillis()
    val direction = if (current > previous) 1 else -1
    Log.i(TAG, "Volumen $previous -> $current")

    if (gestureDirection != direction || now - lastChangeAt > GAP_MS) {
      gestureStartAt = now
      gestureStartVolume = previous
      gestureDirection = direction
      skipped = false
    }

    lastChangeAt = now

    if (!skipped && now - gestureStartAt >= HOLD_MS) {
      skipped = true
      setVolume(audio, gestureStartVolume, showUi = false)
      emit(if (direction > 0) "next" else "previous")
    }
  }

  private fun isOurMusicPlaying(audio: AudioManager): Boolean = audio.isMusicActive

  private fun setVolume(audio: AudioManager, index: Int, showUi: Boolean) {
    if (index < 0) return
    suppressBroadcasts = true
    try {
      val flags = if (showUi) AudioManager.FLAG_SHOW_UI else 0
      audio.setStreamVolume(AudioManager.STREAM_MUSIC, index, flags)
      remoteProvider?.currentVolume = index
      lastPolledVolume = index
    } catch (error: Throwable) {
      Log.w(TAG, "No se pudo ajustar el volumen", error)
    } finally {
      mainHandler.postDelayed({ suppressBroadcasts = false }, 200)
    }
  }

  private fun emit(direction: String) {
    val now = SystemClock.uptimeMillis()
    if (now - lastEmitAt < EMIT_GAP_MS) return
    lastEmitAt = now

    val context = reactContext ?: return
    Log.i(TAG, "Salto por volumen: $direction")
    mainHandler.post {
      try {
        if (!context.hasActiveReactInstance()) return@post
        context
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit(EVENT_NAME, direction)
      } catch (error: Throwable) {
        Log.w(TAG, "No se pudo enviar el salto por volumen", error)
      }
    }
  }
}
