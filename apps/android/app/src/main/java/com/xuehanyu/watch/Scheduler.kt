package com.xuehanyu.watch

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Lịch chạy:
 * - WorkManager hỏi server mỗi ~15 phút (mức tối thiểu Android cho phép) để báo hoàn thành bài.
 * - AlarmManager báo thức đúng giờ nhắc mỗi ngày (chạy cả khi máy đang nghỉ).
 */
object Scheduler {
    private const val PERIODIC = "watch-periodic"
    private const val REMINDER_RETRY = "watch-reminder-retry"

    private val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    fun applyAll(context: Context) {
        if (Prefs(context).configured) {
            schedulePeriodic(context)
            scheduleAlarm(context)
        } else {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
            WorkManager.getInstance(context).cancelUniqueWork(REMINDER_RETRY)
            alarmManager(context).cancel(alarmIntent(context))
        }
    }

    private fun schedulePeriodic(context: Context) {
        val req = PeriodicWorkRequestBuilder<CheckWorker>(15, TimeUnit.MINUTES)
            .setConstraints(network)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, req)
    }

    /** Báo thức lần tới: giờ nhắc hôm nay nếu chưa qua, không thì ngày mai. */
    fun scheduleAlarm(context: Context) {
        val p = Prefs(context)
        if (!p.configured) return
        val now = Calendar.getInstance()
        val at = (now.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY, p.reminderHour)
            set(Calendar.MINUTE, p.reminderMinute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (!after(now)) add(Calendar.DAY_OF_MONTH, 1)
        }
        val am = alarmManager(context)
        val pi = alarmIntent(context)
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.timeInMillis, pi)
        } else {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.timeInMillis, pi)
        }
    }

    /** Báo thức tới giờ mà không đọc được server: thử lại khi có mạng (chỉ nhắc nếu vẫn còn trong ngày). */
    fun enqueueReminderRetry(context: Context) {
        val req = OneTimeWorkRequestBuilder<CheckWorker>()
            .setConstraints(network)
            .setBackoffCriteria(BackoffPolicy.LINEAR, 5, TimeUnit.MINUTES)
            .setInputData(workDataOf(CheckWorker.KEY_MODE to Checker.Mode.REMINDER.name, CheckWorker.KEY_DAY to localDay()))
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(REMINDER_RETRY, ExistingWorkPolicy.REPLACE, req)
    }

    fun localDay(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Calendar.getInstance().time)

    private fun alarmManager(context: Context) = context.getSystemService(AlarmManager::class.java)

    private fun alarmIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context, 0, Intent(context, ReminderAlarmReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}

class CheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val requested = inputData.getString(KEY_MODE)?.let { Checker.Mode.valueOf(it) } ?: Checker.Mode.PERIODIC
        // Lần thử lại của báo thức mà đã sang ngày khác thì chỉ kiểm tra như thường.
        val mode = if (requested == Checker.Mode.REMINDER && inputData.getString(KEY_DAY) != Scheduler.localDay()) {
            Checker.Mode.PERIODIC
        } else requested
        val r = Checker.run(applicationContext, mode)
        return if (r is FetchResult.Failed && requested == Checker.Mode.REMINDER && runAttemptCount < 6) Result.retry()
        else Result.success()
    }

    companion object {
        const val KEY_MODE = "mode"
        const val KEY_DAY = "day"
    }
}

/** Tới giờ nhắc: đặt báo thức ngày mai, rồi đọc server và nhắc nếu bài chưa xong. */
class ReminderAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Scheduler.scheduleAlarm(context)
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val r = Checker.run(context, Checker.Mode.REMINDER, timeoutMs = 8_000)
                if (r is FetchResult.Failed) Scheduler.enqueueReminderRetry(context)
            } catch (e: Exception) {
                Scheduler.enqueueReminderRetry(context)
            } finally {
                pending.finish()
            }
        }
    }
}

/** Khởi động lại máy / cập nhật app / đổi giờ hệ thống: báo thức bị xoá, phải đặt lại. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> Scheduler.applyAll(context)
        }
    }
}
