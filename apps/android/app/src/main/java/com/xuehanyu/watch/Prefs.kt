package com.xuehanyu.watch

import android.content.Context
import android.content.SharedPreferences

/** Cấu hình + trạng thái đã gửi tin, lưu trong SharedPreferences. */
class Prefs(context: Context) {
    private val sp: SharedPreferences = context.applicationContext.getSharedPreferences("watch", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = sp.getString("server", null) ?: DEFAULT_SERVER
        set(v) = sp.edit().putString("server", v).apply()

    var account: String?
        get() = sp.getString("account", null)
        set(v) = sp.edit().putString("account", v).apply()

    var code: String?
        get() = sp.getString("code", null)
        set(v) = sp.edit().putString("code", v).apply()

    val configured: Boolean get() = !account.isNullOrBlank() && !code.isNullOrBlank()

    var reminderHour: Int
        get() = sp.getInt("hour", 20)
        set(v) = sp.edit().putInt("hour", v).apply()

    var reminderMinute: Int
        get() = sp.getInt("minute", 0)
        set(v) = sp.edit().putInt("minute", v).apply()

    /** JSON của lần đọc thành công gần nhất, để hiện lại khi mở app. */
    var lastStatusJson: String?
        get() = sp.getString("lastStatus", null)
        set(v) = sp.edit().putString("lastStatus", v).apply()

    var lastCheckAt: Long
        get() = sp.getLong("lastCheckAt", 0)
        set(v) = sp.edit().putLong("lastCheckAt", v).apply()

    var lastError: String?
        get() = sp.getString("lastError", null)
        set(v) = sp.edit().putString("lastError", v).apply()

    /** Ngày (YYYY-MM-DD, giờ VN của server) đã gửi từng loại tin; mỗi loại tối đa 1 lần / ngày. */
    fun sentOn(kind: String): String? = sp.getString("sent:$kind", null)
    fun markSent(kind: String, date: String) {
        sp.edit().putString("sent:$kind", date).commit()
    }

    /** Đã báo lỗi sai mã chưa (báo một lần, tới khi đọc lại được). */
    var authErrorNotified: Boolean
        get() = sp.getBoolean("authErrorNotified", false)
        set(v) = sp.edit().putBoolean("authErrorNotified", v).apply()

    fun clearAccount() {
        sp.edit()
            .remove("account").remove("code").remove("lastStatus").remove("lastCheckAt").remove("lastError")
            .remove("sent:${KIND_REMINDER}").remove("sent:${KIND_INACTIVE}").remove("sent:${KIND_COMPLETED}")
            .remove("authErrorNotified")
            .commit()
    }

    companion object {
        const val DEFAULT_SERVER = "https://chinese-learning.pna7702.workers.dev"
        const val KIND_REMINDER = "reminder"
        const val KIND_INACTIVE = "inactive"
        const val KIND_COMPLETED = "completed"
    }
}
