package com.pocketpal.keepalive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The alarm set when the app is left and not reopened in time. */
class KeepAliveExpiryReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        KeepAlive.onExpired(context.applicationContext)
    }
}
