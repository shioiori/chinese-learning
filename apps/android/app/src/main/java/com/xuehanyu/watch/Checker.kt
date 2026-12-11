package com.xuehanyu.watch

import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.util.Calendar

/** Đọc tình trạng bài từ server rồi quyết định gửi tin nào. Mỗi loại tin tối đa 1 lần / ngày. */
object Checker {
    enum class Mode {
        /** Kiểm tra định kỳ ~15 phút: báo hoàn thành; đã qua giờ nhắc mà chưa nhắc (báo thức bị lỡ) thì nhắc bù. */
        PERIODIC,
        /** Đúng giờ nhắc. */
        REMINDER,
        /** Bấm "Kiểm tra ngay": như PERIODIC. */
        MANUAL,
        /** Vừa lưu tài khoản: không gửi tin cho những gì đã xảy ra trước đó, chỉ ghi mốc. */
        SETUP,
    }

    private val lock = Mutex()

    suspend fun run(context: Context, mode: Mode, timeoutMs: Int = 15_000): FetchResult? = lock.withLock {
        withContext(Dispatchers.IO) {
            val p = Prefs(context)
            val account = p.account
            val code = p.code
            if (account.isNullOrBlank() || code.isNullOrBlank()) return@withContext null
            val r = Api.fetchStatus(p.serverUrl, account, code, timeoutMs)
            p.lastCheckAt = System.currentTimeMillis()
            when (r) {
                is FetchResult.Ok -> {
                    p.lastStatusJson = r.json
                    p.lastError = null
                    p.authErrorNotified = false
                    handle(context, p, r.status, mode)
                }
                is FetchResult.Rejected -> {
                    p.lastError = r.message
                    if (!p.authErrorNotified && mode != Mode.MANUAL && mode != Mode.SETUP) {
                        Notifications.show(context, Notifications.ID_REJECTED, Messages.rejected(account, r.message), NotificationCompat.CATEGORY_ERROR)
                        p.authErrorNotified = true
                    }
                }
                is FetchResult.Failed -> p.lastError = r.message
            }
            r
        }
    }

    /** Giờ nhắc hôm nay (giờ máy) đã tới chưa. */
    fun reminderPassed(p: Prefs, now: Calendar = Calendar.getInstance()): Boolean {
        val at = (now.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY, p.reminderHour)
            set(Calendar.MINUTE, p.reminderMinute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        return !now.before(at)
    }

    private fun handle(context: Context, p: Prefs, s: WatchStatus, mode: Mode) {
        val t = s.today ?: return // chưa có bài hằng ngày (chưa xong khảo sát)
        if (t.completed) {
            if (p.sentOn(Prefs.KIND_COMPLETED) != s.date) {
                if (mode != Mode.SETUP) {
                    val nm = NotificationManagerCompat.from(context)
                    nm.cancel(Notifications.ID_REMINDER)
                    nm.cancel(Notifications.ID_INACTIVE)
                    Notifications.show(context, Notifications.ID_COMPLETED, Messages.completed(s), NotificationCompat.CATEGORY_STATUS)
                }
                p.markSent(Prefs.KIND_COMPLETED, s.date)
            }
            return
        }
        val due = mode == Mode.REMINDER || reminderPassed(p)
        if (!due) return
        if (mode == Mode.SETUP) {
            // Lưu tài khoản sau giờ nhắc: không nhắc ngay, từ mai mới nhắc.
            p.markSent(Prefs.KIND_REMINDER, s.date)
            p.markSent(Prefs.KIND_INACTIVE, s.date)
            return
        }
        if (p.sentOn(Prefs.KIND_REMINDER) != s.date) {
            Notifications.show(context, Notifications.ID_REMINDER, Messages.reminder(s))
            p.markSent(Prefs.KIND_REMINDER, s.date)
        }
        if (s.missed >= s.inactiveAlertDays && p.sentOn(Prefs.KIND_INACTIVE) != s.date) {
            Notifications.show(context, Notifications.ID_INACTIVE, Messages.inactive(s))
            p.markSent(Prefs.KIND_INACTIVE, s.date)
        }
    }
}
