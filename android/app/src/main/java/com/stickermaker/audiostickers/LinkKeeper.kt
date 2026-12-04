package com.stickermaker.audiostickers

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/**
 * Keeps the app awake while WhatsApp is being linked.
 *
 * To type the 8-character code you switch to WhatsApp, and Android soon freezes apps in the background. But
 * linking ends with a short exchange between WhatsApp's servers and this app's WhatsApp Web: if the app is
 * frozen then, WhatsApp Web stays on «Logging in…» for good. A foreground service (with its notification)
 * tells Android not to freeze the app. It stops by itself once linked (the panel asks), or after 5 minutes.
 */
class LinkKeeper : Service() {
    companion object {
        const val CHANNEL = "linking"
        const val EXTRA_TITLE = "title"
        const val EXTRA_TEXT = "text"
        const val EXTRA_CHANNEL = "channel"
        const val MAX_MS = 5 * 60 * 1000L
    }

    private val handler = Handler(Looper.getMainLooper())
    private val stop = Runnable { stopSelf() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, intent?.getStringExtra(EXTRA_CHANNEL) ?: "Linking WhatsApp", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
        val n = Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_fab)
            .setContentTitle(intent?.getStringExtra(EXTRA_TITLE) ?: "Linking WhatsApp…")
            .setContentText(intent?.getStringExtra(EXTRA_TEXT) ?: "")
            .setStyle(Notification.BigTextStyle().bigText(intent?.getStringExtra(EXTRA_TEXT) ?: ""))
            .setOngoing(true)
            .setContentIntent(open)
            .build()
        try {
            startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } catch (e: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }
        handler.removeCallbacks(stop)
        handler.postDelayed(stop, MAX_MS)
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacks(stop)
        super.onDestroy()
    }
}
