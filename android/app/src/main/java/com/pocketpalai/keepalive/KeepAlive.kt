package com.pocketpal.keepalive

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.ReactApplicationContext
import java.lang.ref.WeakReference

data class KeepAliveCopy(
    val title: String,
    val text: String,
    val unloadLabel: String,
    val channelName: String,
)

/** The process's keep-alive state. It outlives any React instance. Main thread only. */
internal object KeepAlive {
    const val UNLOAD_EVENT = "keepAliveUnload"
    const val TASK_REMOVED_EVENT = "keepAliveTaskRemoved"
    const val EXPIRED_EVENT = "keepAliveExpired"
    /** How long a model stays loaded while the app is not reopened. */
    const val IDLE_LIMIT_MS = 30 * 60 * 1000L
    private const val TAG = "KeepAlive"

    private var reactContext = WeakReference<ReactApplicationContext>(null)

    /** Set when the app is swiped away, until it is opened again. */
    private var closed = false

    var copy = KeepAliveCopy("", "", "", "")
        private set

    /** A model is loaded and the service was asked to keep it. */
    private var holding = false
    private var inForeground = false

    fun attach(react: ReactApplicationContext) {
        reactContext = WeakReference(react)
    }

    fun detach(react: ReactApplicationContext) {
        if (reactContext.get() === react) {
            reactContext.clear()
        }
    }

    fun emit(event: String): Boolean {
        val react = reactContext.get() ?: return false
        if (!react.hasActiveReactInstance()) {
            return false
        }
        react.emitDeviceEvent(event)
        return true
    }

    fun onForeground(context: Context) {
        inForeground = true
        cancelExpiry(context)
    }

    /** The countdown runs from the moment the app is left, screen off included. */
    fun onBackground(context: Context) {
        inForeground = false
        if (holding) {
            scheduleExpiry(context)
        }
    }

    fun onTaskRemoved(context: Context) {
        holding = false
        cancelExpiry(context)
        closed = true
        emit(TASK_REMOVED_EVENT)
    }

    /** False when the service may not start now; the caller tries again later. */
    fun start(context: Context, hasActivity: Boolean, copy: KeepAliveCopy): Boolean {
        // A load that finishes after the swipe must not bring the notification back.
        if (closed && !hasActivity) {
            return false
        }
        closed = false
        this.copy = copy
        // A load that ends while the app is away starts its countdown now, with
        // or without a notification: the model is in memory either way.
        if (!holding && !inForeground) {
            scheduleExpiry(context)
        }
        holding = true
        return try {
            ContextCompat.startForegroundService(context, serviceIntent(context))
            true
        } catch (e: Exception) {
            // Android 12+ refuses a start from the background without the
            // battery exemption.
            Log.w(TAG, "start refused", e)
            false
        }
    }

    fun onExpired(context: Context) {
        // With no JS left there is no model to keep.
        if (!emit(EXPIRED_EVENT)) {
            stop(context)
        }
    }

    fun stop(context: Context) {
        holding = false
        cancelExpiry(context)
        context.stopService(serviceIntent(context))
    }

    private fun scheduleExpiry(context: Context) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val at = SystemClock.elapsedRealtime() + IDLE_LIMIT_MS
        // Exact alarms come with the battery exemption; without it Android may
        // deliver this some minutes late.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
            alarms.setExactAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                at,
                expiryIntent(context),
            )
        } else {
            alarms.setAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                at,
                expiryIntent(context),
            )
        }
    }

    private fun cancelExpiry(context: Context) {
        context.getSystemService(AlarmManager::class.java).cancel(expiryIntent(context))
    }

    private fun expiryIntent(context: Context): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, KeepAliveExpiryReceiver::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )

    private fun serviceIntent(context: Context) =
        Intent(context, KeepAliveService::class.java)
}
