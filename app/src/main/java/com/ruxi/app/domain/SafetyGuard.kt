package com.ruxi.app.domain

object SafetyGuard {

    /**
     * 端侧硬短路：命中安全词时，不发起任何网络请求。
     * 归一化会去掉空格与标点，避免「红 灯」「红。灯」绕过。
     */
    fun triggered(input: String, safeword: String): Boolean {
        val word = normalize(safeword)
        if (word.isEmpty()) return false
        return normalize(input).contains(word)
    }

    private fun normalize(value: String): String =
        value.lowercase().filter { it.isLetterOrDigit() }
}
