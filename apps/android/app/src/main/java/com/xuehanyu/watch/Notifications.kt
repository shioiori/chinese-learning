package com.xuehanyu.watch

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/** Nội dung một tin. */
data class Message(val title: String, val body: String, val openWeb: Boolean = true)

/** Câu chữ của các tin, viết cho người theo dõi (ngôi thứ ba). Khớp tin Web Push của web (PLAN.md mục 9.2). */
object Messages {
    fun reminder(s: WatchStatus): Message {
        val t = s.today!!
        val progress = if (t.done > 0) "Còn ${t.remaining} câu chưa làm (đã qua ${t.done}/${t.total})."
        else "Chưa làm câu nào, còn ${t.remaining} câu."
        val lines = mutableListOf("Người dùng ${s.displayName} chưa hoàn thành bài tập của hôm nay.", progress)
        missedLine(s.missed, s.idle)?.let { lines += it }
        return Message("📚 ${s.displayName} chưa xong bài hôm nay", lines.joinToString("\n"))
    }

    /** Như web: chỉ thêm khi đã từ 2 ngày liền (gồm hôm nay) chưa xong bài. */
    fun missedLine(missed: Int, idle: Int): String? = when {
        missed < 2 -> null
        idle >= missed -> "Đã $missed ngày liền chưa học câu nào."
        idle == 0 -> "Đã $missed ngày liền chưa xong bài."
        else -> "Đã $missed ngày liền chưa xong bài, trong đó $idle ngày chưa học câu nào."
    }

    fun inactive(s: WatchStatus): Message = Message(
        "⚠️ ${s.missed} ngày liền chưa xong bài",
        "${s.displayName} đã liên tục ${s.missed} ngày không hoàn thành bài tập. " +
            "Bài hôm nay còn ${s.today?.remaining ?: 0} câu, gồm cả phần làm bù.",
    )

    fun completed(s: WatchStatus): Message {
        val t = s.today!!
        val parts = mutableListOf("Đúng ${t.correct}/${t.total}")
        if (t.newWords > 0) parts += "+${t.newWords} từ mới"
        if (s.streak > 0) parts += "chuỗi ${s.streak} ngày 🔥"
        return Message("🎉 ${s.displayName} đã hoàn thành bài hôm nay", parts.joinToString(" · "))
    }

    fun rejected(account: String, reason: String) = Message(
        "Không theo dõi được $account",
        "$reason. Mở app để nhập lại mã theo dõi (tạo mã mới trong web: Cài đặt → App Android theo dõi).",
        openWeb = false,
    )

    fun test() = Message(
        "✅ Thông báo đã hoạt động",
        "Máy này sẽ nhận nhắc bài đúng giờ đã đặt và tin khi làm xong bài.",
        openWeb = false,
    )
}

object Notifications {
    /** Đổi id kênh nếu cần đổi mức ưu tiên: Android không cho sửa mức của kênh đã tạo. */
    private const val CHANNEL_ID = "watch_alerts_v1"

    const val ID_REMINDER = 1
    const val ID_INACTIVE = 2
    const val ID_COMPLETED = 3
    const val ID_REJECTED = 4
    const val ID_TEST = 5

    /** Kênh mức cao nhất cho thông báo thường: banner nổi, chuông, rung, hiện cả trên màn hình khoá. */
    fun ensureChannel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return
        val ch = NotificationChannel(CHANNEL_ID, "Bài tập hằng ngày", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Nhắc bài chưa xong, cảnh báo bỏ bài và tin hoàn thành bài"
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 400, 200, 400)
            enableLights(true)
            lightColor = 0xFFB8322A.toInt()
            lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            setShowBadge(true)
            setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build(),
            )
        }
        nm.createNotificationChannel(ch)
    }

    fun canPost(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return false
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun show(context: Context, id: Int, msg: Message, category: String = NotificationCompat.CATEGORY_REMINDER) {
        ensureChannel(context)
        if (!canPost(context)) return
        val open = PendingIntent.getActivity(
            context, id,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val b = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notify)
            .setColor(0xFFB8322A.toInt())
            .setContentTitle(msg.title)
            .setContentText(msg.body.lineSequence().first())
            .setStyle(NotificationCompat.BigTextStyle().bigText(msg.body))
            .setPriority(NotificationCompat.PRIORITY_MAX) // Android 7 trở xuống; từ 8 dùng mức của kênh
            .setCategory(category)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(open)
        if (msg.openWeb) {
            val web = PendingIntent.getActivity(
                context, 100 + id,
                Intent(Intent.ACTION_VIEW, Uri.parse(Prefs(context).serverUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            b.addAction(0, "Mở web", web)
        }
        try {
            NotificationManagerCompat.from(context).notify(id, b.build())
        } catch (e: SecurityException) {
            // Quyền thông báo bị thu hồi giữa chừng.
        }
    }
}
