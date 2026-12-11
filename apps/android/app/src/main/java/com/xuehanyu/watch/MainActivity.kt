package com.xuehanyu.watch

import android.Manifest
import android.app.TimePickerDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : ComponentActivity() {
    private lateinit var prefs: Prefs

    private lateinit var statusTitle: TextView
    private lateinit var statusText: TextView
    private lateinit var lastCheck: TextView
    private lateinit var checkNow: Button
    private lateinit var account: EditText
    private lateinit var code: EditText
    private lateinit var server: EditText
    private lateinit var toggleAdvanced: TextView
    private lateinit var formError: TextView
    private lateinit var save: Button
    private lateinit var stop: Button
    private lateinit var reminderTime: TextView
    private lateinit var permissionHint: TextView
    private lateinit var battery: Button

    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) { renderPermission() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        prefs = Prefs(this)
        Notifications.ensureChannel(this)

        statusTitle = findViewById(R.id.statusTitle)
        statusText = findViewById(R.id.statusText)
        lastCheck = findViewById(R.id.lastCheck)
        checkNow = findViewById(R.id.checkNow)
        account = findViewById(R.id.account)
        code = findViewById(R.id.code)
        server = findViewById(R.id.server)
        toggleAdvanced = findViewById(R.id.toggleAdvanced)
        formError = findViewById(R.id.formError)
        save = findViewById(R.id.save)
        stop = findViewById(R.id.stop)
        reminderTime = findViewById(R.id.reminderTime)
        permissionHint = findViewById(R.id.permissionHint)
        battery = findViewById(R.id.battery)

        account.setText(prefs.account ?: "")
        code.setText(prefs.code ?: "")
        server.setText(prefs.serverUrl)

        toggleAdvanced.setOnClickListener {
            val show = server.visibility != View.VISIBLE
            server.visibility = if (show) View.VISIBLE else View.GONE
            toggleAdvanced.text = if (show) "Nâng cao ▴" else "Nâng cao ▾"
        }
        save.setOnClickListener { onSave() }
        stop.setOnClickListener { onStopWatching() }
        checkNow.setOnClickListener { onCheckNow() }
        findViewById<Button>(R.id.changeTime).setOnClickListener { onChangeTime() }
        findViewById<Button>(R.id.testNotify).setOnClickListener { onTestNotify() }
        battery.setOnClickListener { onBattery() }
        findViewById<Button>(R.id.openWeb).setOnClickListener {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(prefs.serverUrl)))
        }

        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        // Đặt lại lịch mỗi lần mở app, phòng khi hệ thống đã xoá.
        Scheduler.applyAll(this)
    }

    override fun onResume() {
        super.onResume()
        render()
        renderPermission()
        if (prefs.configured) onCheckNow()
    }

    private fun onSave() {
        val acc = account.text.toString().trim()
        val c = code.text.toString().trim()
        val url = server.text.toString().trim().trimEnd('/').ifBlank { Prefs.DEFAULT_SERVER }
        if (acc.isEmpty() || c.isEmpty()) return showFormError("Nhập tên đăng nhập / email và mã theo dõi")
        if (!url.startsWith("https://") && !url.startsWith("http://10.0.2.2") && !url.startsWith("http://localhost")) {
            return showFormError("Địa chỉ web phải bắt đầu bằng https://")
        }
        showFormError(null)
        save.isEnabled = false
        save.text = "Đang kiểm tra…"
        lifecycleScope.launch {
            val r = withContext(Dispatchers.IO) { Api.fetchStatus(url, acc, c) }
            save.isEnabled = true
            save.text = "Lưu và bắt đầu theo dõi"
            when (r) {
                is FetchResult.Ok -> {
                    val changed = !acc.equals(prefs.account, ignoreCase = true) || url != prefs.serverUrl
                    if (changed) prefs.clearAccount()
                    prefs.account = acc
                    prefs.code = c
                    prefs.serverUrl = url
                    // Ghi mốc: không báo lại những gì đã xảy ra trước lúc lưu.
                    Checker.run(this@MainActivity, Checker.Mode.SETUP)
                    Scheduler.applyAll(this@MainActivity)
                    Toast.makeText(this@MainActivity, "Đang theo dõi ${r.status.displayName}", Toast.LENGTH_SHORT).show()
                    render()
                }
                is FetchResult.Rejected -> showFormError(r.message)
                is FetchResult.Failed -> showFormError(r.message)
            }
        }
    }

    private fun onStopWatching() {
        prefs.clearAccount()
        Scheduler.applyAll(this)
        account.setText("")
        code.setText("")
        render()
    }

    private fun onCheckNow() {
        if (!prefs.configured) return
        checkNow.isEnabled = false
        checkNow.text = "Đang kiểm tra…"
        lifecycleScope.launch {
            Checker.run(this@MainActivity, Checker.Mode.MANUAL)
            checkNow.isEnabled = true
            checkNow.text = "Kiểm tra ngay"
            render()
        }
    }

    private fun onChangeTime() {
        TimePickerDialog(this, { _, h, m ->
            prefs.reminderHour = h
            prefs.reminderMinute = m
            Scheduler.scheduleAlarm(this)
            render()
        }, prefs.reminderHour, prefs.reminderMinute, true).show()
    }

    private fun onTestNotify() {
        if (!Notifications.canPost(this)) {
            if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
                shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)
            ) {
                askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                openNotificationSettings()
            }
            return
        }
        Notifications.show(this, Notifications.ID_TEST, Messages.test())
    }

    private fun onBattery() {
        val pm = getSystemService(PowerManager::class.java)
        if (pm.isIgnoringBatteryOptimizations(packageName)) {
            Toast.makeText(this, "App đã được phép chạy nền", Toast.LENGTH_SHORT).show()
            return
        }
        try {
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        } catch (e: Exception) {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }
    }

    private fun openNotificationSettings() {
        startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
    }

    private fun showFormError(msg: String?) {
        formError.text = msg ?: ""
        formError.visibility = if (msg == null) View.GONE else View.VISIBLE
    }

    private fun renderPermission() {
        if (Notifications.canPost(this)) {
            permissionHint.visibility = View.GONE
        } else {
            permissionHint.visibility = View.VISIBLE
            permissionHint.text = "Thông báo của app đang bị tắt. Bấm \"Gửi thông báo thử\" để bật."
        }
        val pm = getSystemService(PowerManager::class.java)
        battery.text = if (pm.isIgnoringBatteryOptimizations(packageName)) "Đã cho phép chạy nền ✓"
        else "Cho phép chạy nền (tắt tối ưu pin)"
    }

    private fun render() {
        reminderTime.text = String.format(Locale.US, "%02d:%02d", prefs.reminderHour, prefs.reminderMinute)
        val configured = prefs.configured
        stop.visibility = if (configured) View.VISIBLE else View.GONE
        checkNow.visibility = if (configured) View.VISIBLE else View.GONE
        if (!configured) {
            statusTitle.text = "Tình trạng hôm nay"
            statusText.text = "Chưa có tài khoản theo dõi. Nhập tên đăng nhập / email và mã theo dõi bên dưới."
            lastCheck.text = ""
            return
        }
        val s = prefs.lastStatusJson?.let { runCatching { WatchStatus.parse(it) }.getOrNull() }
        if (s == null) {
            statusTitle.text = "Tình trạng hôm nay"
            statusText.text = "Chưa đọc được tình trạng."
        } else {
            statusTitle.text = "Hôm nay · ${s.displayName}"
            statusText.text = describe(s)
        }
        val at = prefs.lastCheckAt
        val time = if (at > 0) "Kiểm tra lúc " + SimpleDateFormat("HH:mm dd/MM", Locale.US).format(Date(at)) else ""
        val err = prefs.lastError
        lastCheck.text = if (err != null) "$time · Lỗi: $err".trimStart(' ', '·') else time
        lastCheck.setTextColor(getColor(if (err != null) R.color.son else R.color.ink_muted))
    }

    private fun describe(s: WatchStatus): String {
        val t = s.today ?: return "Tài khoản chưa làm khảo sát trình độ nên chưa có bài hằng ngày."
        val lines = mutableListOf<String>()
        if (t.completed) {
            val at = t.completedAt?.let { iso ->
                runCatching {
                    val d = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSX", Locale.US).parse(iso)!!
                    " lúc " + SimpleDateFormat("HH:mm", Locale.US).format(d)
                }.getOrDefault("")
            } ?: ""
            lines += "✅ Đã xong bài hôm nay$at."
            lines += Messages.completed(s).body
        } else {
            lines += if (t.done > 0) "Chưa xong: đã qua ${t.done}/${t.total} câu, còn ${t.remaining} câu."
            else "Chưa làm câu nào (${t.total} câu)."
            Messages.missedLine(s.missed, s.idle)?.let { lines += it }
            if (s.streak > 0) lines += "Chuỗi ${s.streak} ngày."
        }
        return lines.joinToString("\n")
    }
}
