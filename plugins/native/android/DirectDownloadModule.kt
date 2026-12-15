package org.masjidmanager.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class DirectDownloadModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val CHANNEL_ID = "mm_downloads"
    private const val CHANNEL_NAME = "Downloads"
    private const val CHUNK_SIZE = 32 * 1024
    private val notificationIdCounter = AtomicInteger(4000)
  }

  private val executor = Executors.newSingleThreadExecutor()

  override fun getName(): String = "DirectDownload"

  private fun ensureNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return
      if (manager.getNotificationChannel(CHANNEL_ID) == null) {
        val channel = NotificationChannel(
          CHANNEL_ID,
          CHANNEL_NAME,
          NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
          description = "Shows download progress and completion for reports and documents"
          setSound(null, null)
        }
        manager.createNotificationChannel(channel)
      }
    }
  }

  private fun canPostNotifications(): Boolean {
    if (!NotificationManagerCompat.from(reactContext).areNotificationsEnabled()) {
      return false
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      return ContextCompat.checkSelfPermission(
        reactContext,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
    }
    return true
  }

  private fun notifySafely(notificationId: Int, builder: NotificationCompat.Builder) {
    if (!canPostNotifications()) return
    try {
      NotificationManagerCompat.from(reactContext).notify(notificationId, builder.build())
    } catch (_: SecurityException) {
      // Ignore if notification permission was revoked mid-download
    } catch (_: Exception) {
      // Never fail a file download because of a notification error
    }
  }

  private fun updateProgressNotification(notificationId: Int, title: String, progress: Int) {
    val builder = NotificationCompat.Builder(reactContext, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle(title)
      .setContentText("Downloading...")
      .setOnlyAlertOnce(true)
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setProgress(100, progress.coerceIn(0, 100), false)
    notifySafely(notificationId, builder)
  }

  private fun postCompletionNotification(
    notificationId: Int,
    filename: String,
    uri: Uri,
    mimeType: String
  ) {
    val viewIntent = Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(uri, mimeType)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0

    val contentIntent = PendingIntent.getActivity(
      reactContext,
      notificationId,
      viewIntent,
      pendingFlags
    )

    val builder = NotificationCompat.Builder(reactContext, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_download_done)
      .setContentTitle(filename)
      .setContentText("Download complete • Tap to open")
      .setProgress(0, 0, false)
      .setOngoing(false)
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setContentIntent(contentIntent)

    notifySafely(notificationId, builder)
  }

  private fun postErrorNotification(notificationId: Int, filename: String) {
    val builder = NotificationCompat.Builder(reactContext, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_notify_error)
      .setContentTitle(filename)
      .setContentText("Download failed")
      .setProgress(0, 0, false)
      .setOngoing(false)
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
    notifySafely(notificationId, builder)
  }

  private fun sanitizeFilename(raw: String): String {
    val cleaned = raw.trim().replace(Regex("[/\\\\?%*:|\"<>]"), "_")
    return if (cleaned.isNotEmpty()) cleaned else "document.pdf"
  }

  private fun deduplicateFile(dir: File, filename: String): File {
    var candidate = File(dir, filename)
    if (!candidate.exists()) return candidate

    val dotIndex = filename.lastIndexOf('.')
    val base = if (dotIndex > 0) filename.substring(0, dotIndex) else filename
    val ext = if (dotIndex > 0) filename.substring(dotIndex) else ""

    var counter = 1
    while (candidate.exists() && counter < 1000) {
      candidate = File(dir, "$base ($counter)$ext")
      counter++
    }
    return candidate
  }

  @ReactMethod
  fun saveToDownloads(
    filename: String,
    mimeType: String,
    base64Data: String,
    promise: Promise
  ) {
    executor.execute {
      val safeName = sanitizeFilename(filename)
      val safeMime = mimeType.split(";").firstOrNull()?.trim()?.takeIf { it.isNotEmpty() }
        ?: "application/octet-stream"
      val notifId = notificationIdCounter.incrementAndGet()

      try {
        ensureNotificationChannel()
        updateProgressNotification(notifId, safeName, 15)

        val cleanBase64 = if (base64Data.startsWith("data:") && base64Data.contains(",")) {
          base64Data.substringAfter(",")
        } else {
          base64Data
        }.trim()

        val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
        if (bytes.isEmpty()) {
          throw IllegalArgumentException("Decoded file payload is empty")
        }

        updateProgressNotification(notifId, safeName, 45)

        val savedUri: Uri
        var finalName = safeName

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val resolver = reactContext.contentResolver
          val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, safeName)
            put(MediaStore.Downloads.MIME_TYPE, safeMime)
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.Downloads.IS_PENDING, 1)
          }

          val insertedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IOException("Failed to create MediaStore Downloads entry")

          try {
            val outStream = resolver.openOutputStream(insertedUri)
              ?: throw IOException("Failed to open MediaStore output stream")

            outStream.use { stream ->
              var offset = 0
              var lastReportedPct = 45
              while (offset < bytes.size) {
                val len = minOf(CHUNK_SIZE, bytes.size - offset)
                stream.write(bytes, offset, len)
                offset += len
                val pct = 45 + ((offset.toLong() * 50L) / bytes.size.toLong()).toInt()
                if (pct - lastReportedPct >= 15 || offset == bytes.size) {
                  lastReportedPct = pct
                  updateProgressNotification(notifId, safeName, pct)
                }
              }
              stream.flush()
            }

            val publishValues = ContentValues().apply {
              put(MediaStore.Downloads.IS_PENDING, 0)
            }
            resolver.update(insertedUri, publishValues, null, null)

            resolver.query(
              insertedUri,
              arrayOf(MediaStore.Downloads.DISPLAY_NAME),
              null,
              null,
              null
            )?.use { cursor ->
              if (cursor.moveToFirst()) {
                val colIdx = cursor.getColumnIndex(MediaStore.Downloads.DISPLAY_NAME)
                if (colIdx >= 0) {
                  val actualName = cursor.getString(colIdx)
                  if (!actualName.isNullOrBlank()) {
                    finalName = actualName
                  }
                }
              }
            }

            savedUri = insertedUri
          } catch (writeErr: Exception) {
            try {
              resolver.delete(insertedUri, null, null)
            } catch (_: Exception) {}
            throw writeErr
          }
        } else {
          val hasWritePermission = ContextCompat.checkSelfPermission(
            reactContext,
            Manifest.permission.WRITE_EXTERNAL_STORAGE
          ) == PackageManager.PERMISSION_GRANTED

          if (!hasWritePermission) {
            throw SecurityException("WRITE_EXTERNAL_STORAGE permission not granted")
          }

          @Suppress("DEPRECATION")
          val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
          if (!downloadsDir.exists() && !downloadsDir.mkdirs()) {
            throw IOException("Could not access Downloads directory")
          }

          val outFile = deduplicateFile(downloadsDir, safeName)
          finalName = outFile.name

          FileOutputStream(outFile).use { stream ->
            var offset = 0
            var lastReportedPct = 45
            while (offset < bytes.size) {
              val len = minOf(CHUNK_SIZE, bytes.size - offset)
              stream.write(bytes, offset, len)
              offset += len
              val pct = 45 + ((offset.toLong() * 50L) / bytes.size.toLong()).toInt()
              if (pct - lastReportedPct >= 15 || offset == bytes.size) {
                lastReportedPct = pct
                updateProgressNotification(notifId, finalName, pct)
              }
            }
            stream.flush()
          }

          MediaScannerConnection.scanFile(
            reactContext,
            arrayOf(outFile.absolutePath),
            arrayOf(safeMime),
            null
          )

          savedUri = FileProvider.getUriForFile(
            reactContext,
            "${reactContext.packageName}.directdownload.provider",
            outFile
          )
        }

        postCompletionNotification(notifId, finalName, savedUri, safeMime)

        val result = Arguments.createMap().apply {
          putString("uri", savedUri.toString())
          putString("filename", finalName)
          putString("savedTo", "downloads")
        }
        promise.resolve(result)
      } catch (err: Exception) {
        postErrorNotification(notifId, safeName)
        promise.reject("E_DIRECT_DOWNLOAD", err.message ?: "Failed to save file", err)
      }
    }
  }
}
