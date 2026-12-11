package com.xuehanyu.watch

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Tình trạng bài hôm nay của tài khoản được theo dõi (POST /api/watch/status). */
data class WatchStatus(
    val displayName: String,
    val username: String,
    val date: String,
    val today: Today?,
    val streak: Int,
    val missed: Int,
    val idle: Int,
    val inactiveAlertDays: Int,
) {
    data class Today(
        val completed: Boolean,
        val total: Int,
        val done: Int,
        val remaining: Int,
        val correct: Int,
        val newWords: Int,
        val completedAt: String?,
    )

    companion object {
        fun parse(json: String): WatchStatus {
            val o = JSONObject(json)
            val t = o.optJSONObject("today")
            return WatchStatus(
                displayName = o.getString("displayName"),
                username = o.getString("username"),
                date = o.getString("date"),
                today = t?.let {
                    Today(
                        completed = it.getBoolean("completed"),
                        total = it.getInt("total"),
                        done = it.getInt("done"),
                        remaining = it.getInt("remaining"),
                        correct = it.getInt("correct"),
                        newWords = it.getInt("newWords"),
                        completedAt = if (it.isNull("completedAt")) null else it.getString("completedAt"),
                    )
                },
                streak = o.getInt("streak"),
                missed = o.getInt("missed"),
                idle = o.getInt("idle"),
                inactiveAlertDays = o.optInt("inactiveAlertDays", 7),
            )
        }
    }
}

sealed class FetchResult {
    data class Ok(val status: WatchStatus, val json: String) : FetchResult()
    /** Sai tài khoản / mã (401) hoặc bị khoá vì sai nhiều lần (429). */
    data class Rejected(val message: String) : FetchResult()
    /** Lỗi mạng / server: thử lại lần sau. */
    data class Failed(val message: String) : FetchResult()
}

object Api {
    /** Chạy trên luồng nền (I/O chặn). */
    fun fetchStatus(serverUrl: String, account: String, code: String, timeoutMs: Int = 15_000): FetchResult {
        val conn = try {
            URL(serverUrl.trimEnd('/') + "/api/watch/status").openConnection() as HttpURLConnection
        } catch (e: Exception) {
            return FetchResult.Failed("Địa chỉ web không hợp lệ")
        }
        return try {
            conn.requestMethod = "POST"
            conn.connectTimeout = timeoutMs
            conn.readTimeout = timeoutMs
            conn.doOutput = true
            conn.setRequestProperty("content-type", "application/json")
            conn.setRequestProperty("accept", "application/json")
            val body = JSONObject().put("account", account).put("code", code).toString()
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val status = conn.responseCode
            val text = (if (status in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            when {
                status in 200..299 -> FetchResult.Ok(WatchStatus.parse(text), text)
                status == 401 || status == 429 || status == 400 -> FetchResult.Rejected(errorMessage(text, status))
                else -> FetchResult.Failed(errorMessage(text, status))
            }
        } catch (e: IOException) {
            FetchResult.Failed("Không kết nối được máy chủ")
        } catch (e: Exception) {
            FetchResult.Failed("Lỗi đọc dữ liệu: ${e.message}")
        } finally {
            conn.disconnect()
        }
    }

    private fun errorMessage(text: String, status: Int): String = try {
        JSONObject(text).optString("message").ifBlank { "Lỗi HTTP $status" }
    } catch (e: Exception) {
        "Lỗi HTTP $status"
    }
}
