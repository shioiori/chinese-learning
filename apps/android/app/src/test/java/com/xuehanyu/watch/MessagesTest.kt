package com.xuehanyu.watch

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MessagesTest {
    // Đúng dạng JSON mà POST /api/watch/status trả về (watchStatusSchema trong packages/shared).
    private val pendingJson = """
        {"displayName":"Lan","username":"lan","date":"2026-12-11",
         "today":{"completed":false,"total":40,"done":22,"remaining":18,"correct":20,"newWords":8,"completedAt":null},
         "streak":0,"missed":8,"idle":3,"inactiveAlertDays":7}
    """.trimIndent()

    private val doneJson = """
        {"displayName":"Lan","username":"lan","date":"2026-12-11",
         "today":{"completed":true,"total":40,"done":40,"remaining":0,"correct":32,"newWords":8,"completedAt":"2026-12-11T12:30:00.000Z"},
         "streak":12,"missed":0,"idle":0,"inactiveAlertDays":7}
    """.trimIndent()

    @Test
    fun parsesStatus() {
        val s = WatchStatus.parse(pendingJson)
        assertEquals("Lan", s.displayName)
        assertEquals(18, s.today!!.remaining)
        assertNull(s.today!!.completedAt)
        assertEquals(7, s.inactiveAlertDays)
        assertNull(WatchStatus.parse("""{"displayName":"A","username":"a","date":"2026-12-11","today":null,"streak":0,"missed":0,"idle":0,"inactiveAlertDays":7}""").today)
        assertEquals("2026-12-11T12:30:00.000Z", WatchStatus.parse(doneJson).today!!.completedAt)
    }

    @Test
    fun reminderText() {
        val m = Messages.reminder(WatchStatus.parse(pendingJson))
        assertEquals("📚 Lan chưa xong bài hôm nay", m.title)
        assertEquals(
            "Người dùng Lan chưa hoàn thành bài tập của hôm nay.\n" +
                "Còn 18 câu chưa làm (đã qua 22/40).\n" +
                "Đã 8 ngày liền chưa xong bài, trong đó 3 ngày chưa học câu nào.",
            m.body,
        )
    }

    @Test
    fun missedLineLikeWeb() {
        assertNull(Messages.missedLine(1, 1))
        assertEquals("Đã 3 ngày liền chưa học câu nào.", Messages.missedLine(3, 3))
        assertEquals("Đã 2 ngày liền chưa xong bài.", Messages.missedLine(2, 0))
    }

    @Test
    fun inactiveAndCompletedText() {
        assertEquals(
            "Lan đã liên tục 8 ngày không hoàn thành bài tập. Bài hôm nay còn 18 câu, gồm cả phần làm bù.",
            Messages.inactive(WatchStatus.parse(pendingJson)).body,
        )
        val c = Messages.completed(WatchStatus.parse(doneJson))
        assertEquals("🎉 Lan đã hoàn thành bài hôm nay", c.title)
        assertEquals("Đúng 32/40 · +8 từ mới · chuỗi 12 ngày 🔥", c.body)
    }
}
