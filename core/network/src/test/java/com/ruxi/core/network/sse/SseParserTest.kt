package com.ruxi.core.network.sse

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SseParserTest {

    @Test
    fun `parses a single event`() {
        val parser = SseParser()
        val events = parser.feed("data: hello\n\n")
        assertEquals(1, events.size)
        assertEquals("hello", events[0].data)
    }

    @Test
    fun `handles chunk split in the middle of a line`() {
        val parser = SseParser()
        assertTrue(parser.feed("da").isEmpty())
        assertTrue(parser.feed("ta: hel").isEmpty())
        val events = parser.feed("lo\n\n")
        assertEquals(1, events.size)
        assertEquals("hello", events[0].data)
    }

    @Test
    fun `handles crlf split across chunks`() {
        val parser = SseParser()
        assertTrue(parser.feed("data: a\r").isEmpty())
        val events = parser.feed("\n\r\n")
        assertEquals(1, events.size)
        assertEquals("a", events[0].data)
    }

    @Test
    fun `crlf line endings keep multiple data lines in one event`() {
        val parser = SseParser()
        val events = parser.feed("data: a\r\ndata: b\r\n\r\n")
        assertEquals(1, events.size)
        assertEquals("a\nb", events[0].data)
    }

    @Test
    fun `joins multi line data with newline`() {
        val parser = SseParser()
        val events = parser.feed("data: line1\ndata: line2\n\n")
        assertEquals(1, events.size)
        assertEquals("line1\nline2", events[0].data)
    }

    @Test
    fun `ignores comments and event names are preserved`() {
        val parser = SseParser()
        val events = parser.feed(": keep-alive\nevent: delta\ndata: x\n\n")
        assertEquals(1, events.size)
        assertEquals("delta", events[0].event)
        assertEquals("x", events[0].data)
    }

    @Test
    fun `flushes pending data on finish`() {
        val parser = SseParser()
        parser.feed("data: tail")
        val events = parser.finish()
        assertEquals(1, events.size)
        assertEquals("tail", events[0].data)
    }

    @Test
    fun `colonless line is treated as field with empty value`() {
        val parser = SseParser()
        val events = parser.feed("data\n\n")
        assertEquals(1, events.size)
        assertEquals("", events[0].data)
    }
}
