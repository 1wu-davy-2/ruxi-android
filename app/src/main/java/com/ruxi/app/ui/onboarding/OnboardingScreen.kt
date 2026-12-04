package com.ruxi.app.ui.onboarding

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private data class Guide(
    val badge: String,
    val title: String,
    val body: String
)

private val GUIDES = listOf(
    Guide("01", "聊天", "所有会话都在这里。每次发送会消耗 1 次额度，剩余次数可在「我的」查看。"),
    Guide("02", "预设", "六位预制角色已准备好，点一下就能开始聊天，也可以自己改。"),
    Guide("03", "我的", "查看账号、重看这份指引、配置中转站与云端服务地址。")
)

@Composable
fun OnboardingScreen(onFinish: () -> Unit) {
    var step by remember { mutableIntStateOf(0) }
    val guide = GUIDES[step]
    val last = step == GUIDES.lastIndex

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(Color(0xFF0B0A0F), Color(0xFF1C1220), Color(0xFF0B0A0F))
                )
            )
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(horizontal = 28.dp, vertical = 48.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onFinish) { Text("跳过") }
            }

            Spacer(Modifier.weight(1f))
            Text(
                text = guide.badge,
                style = MaterialTheme.typography.displayLarge,
                fontWeight = FontWeight.Light,
                letterSpacing = 8.sp,
                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)
            )
            Spacer(Modifier.height(18.dp))
            Text(
                text = guide.title,
                style = MaterialTheme.typography.headlineLarge,
                fontWeight = FontWeight.Light,
                letterSpacing = 6.sp,
                color = MaterialTheme.colorScheme.onBackground
            )
            Spacer(Modifier.height(16.dp))
            Text(
                text = guide.body,
                style = MaterialTheme.typography.bodyMedium,
                lineHeight = 26.sp,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.weight(1f))

            Row(horizontalArrangement = Arrangement.Center) {
                GUIDES.indices.forEach { index ->
                    Box(
                        Modifier
                            .padding(horizontal = 4.dp)
                            .size(if (index == step) 8.dp else 6.dp)
                            .clip(CircleShape)
                            .background(
                                if (index == step) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)
                            )
                    )
                }
            }
            Spacer(Modifier.height(26.dp))

            Row(verticalAlignment = Alignment.CenterVertically) {
                if (!last) {
                    OutlinedButton(
                        onClick = { step += 1 },
                        modifier = Modifier.height(50.dp).weight(1f),
                        shape = RoundedCornerShape(16.dp)
                    ) { Text("下一步") }
                    Spacer(Modifier.width(12.dp))
                }
                Button(
                    onClick = onFinish,
                    modifier = Modifier.height(50.dp).weight(1f),
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary
                    )
                ) { Text(if (last) "开始使用" else "直接开始") }
            }
        }
    }
}
