package com.pocketpal.keepalive

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeKeepAliveSpec

@ReactModule(name = NativeKeepAliveSpec.NAME)
class KeepAliveModule(reactContext: ReactApplicationContext) :
    NativeKeepAliveSpec(reactContext),
    LifecycleEventListener {

    init {
        UiThreadUtil.runOnUiThread { KeepAlive.attach(reactContext) }
        // Called at once with onHostResume when the activity is already up.
        reactContext.addLifecycleEventListener(this)
    }

    override fun onHostResume() {
        KeepAlive.onForeground(reactApplicationContext.applicationContext)
    }

    override fun onHostPause() {
        KeepAlive.onBackground(reactApplicationContext.applicationContext)
    }

    override fun onHostDestroy() = Unit

    override fun addListener(eventName: String) = Unit

    override fun removeListeners(count: Double) = Unit

    override fun start(copy: ReadableMap, promise: Promise) {
        val notification = KeepAliveCopy(
            title = copy.getString("title").orEmpty(),
            text = copy.getString("text").orEmpty(),
            unloadLabel = copy.getString("unloadLabel").orEmpty(),
            channelName = copy.getString("channelName").orEmpty(),
        )
        UiThreadUtil.runOnUiThread {
            promise.resolve(
                KeepAlive.start(
                    reactApplicationContext.applicationContext,
                    reactApplicationContext.currentActivity != null,
                    notification,
                ),
            )
        }
    }

    override fun stop() {
        UiThreadUtil.runOnUiThread {
            KeepAlive.stop(reactApplicationContext.applicationContext)
        }
    }

    override fun getStatus(promise: Promise) {
        val context = reactApplicationContext
        val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        promise.resolve(
            Arguments.createMap().apply {
                putBoolean(
                    "notificationsEnabled",
                    NotificationManagerCompat.from(context).areNotificationsEnabled(),
                )
                putBoolean(
                    "batteryUnrestricted",
                    power.isIgnoringBatteryOptimizations(context.packageName),
                )
            },
        )
    }

    // Keeping a user-loaded model in memory is what the exemption is for here,
    // and this build is not distributed through Play.
    @SuppressLint("BatteryLife")
    override fun requestBatteryExemption(promise: Promise) {
        val request = Intent(
            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:${reactApplicationContext.packageName}"),
        )
        open(request, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS), promise)
    }

    override fun openBatterySettings(promise: Promise) {
        open(
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
            appDetails(),
            promise,
        )
    }

    override fun openNotificationSettings(promise: Promise) {
        val settings = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, reactApplicationContext.packageName)
        } else {
            appDetails()
        }
        open(settings, appDetails(), promise)
    }

    override fun invalidate() {
        val react = reactApplicationContext
        react.removeLifecycleEventListener(this)
        UiThreadUtil.runOnUiThread {
            // A reload drops the model, so nothing is left to keep alive.
            KeepAlive.stop(react.applicationContext)
            KeepAlive.detach(react)
        }
        super.invalidate()
    }

    private fun appDetails() = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.parse("package:${reactApplicationContext.packageName}"),
    )

    private fun open(intent: Intent, fallback: Intent, promise: Promise) {
        for (candidate in listOf(intent, fallback)) {
            try {
                val activity = reactApplicationContext.currentActivity
                if (activity != null) {
                    activity.startActivity(candidate)
                } else {
                    reactApplicationContext.startActivity(
                        candidate.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    )
                }
                promise.resolve(null)
                return
            } catch (e: Exception) {
                // Some vendors ship without one of these screens.
            }
        }
        promise.reject("keep_alive_no_settings", "No settings screen available")
    }
}
