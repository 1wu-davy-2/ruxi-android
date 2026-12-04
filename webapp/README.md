# 入戏 · React 前端

这是 App UI 层的 React 重写版本，替代原来的 Compose 页面。原生 `app/` 仍保留，作为旧版本与数据层参考；React 版目前以独立前端运行，可安装为 PWA。

## 运行

```bash
cd webapp
npm install
npm run dev        # http://127.0.0.1:5178
npm run build      # 产物在 dist/
npm run preview    # 预览生产构建
```

## 这次重写解决了什么

- **返回栈**：所有二级页面（预设 → 新建/编辑、导入、设置）通过 `history.pushState` 入栈，安卓返回键/浏览器返回会回到上一页，不再直接退出 App。底部标签切换用 `replace`，不会把历史堆成十几层。
- **「我的」页**：不再展示邮箱、手机号、会员等级、同步状态等个人云端信息；只保留本地身份、预设/对话统计、当前模型与窗口、常用入口和外观设置。退出登录移到设置页底部。所有说明文字最小 13px，取消了半透明小字。
- **低亮度可读性**：正文对比度 18.8:1，次要文字 13.5:1，三级文字 9.3:1；浅色主题正文 16.3:1。另有「高对比度」「大字号」「浅色主题」三个开关。
- **动效**：页面入场、底部弹层、开关都用 transform/opacity，支持 `prefers-reduced-motion` 与 App 内「动效」开关。

## 设计系统

- 颜色、字号、间距、圆角、动效曲线集中在 `src/styles/tokens.css`
- 深色 / 浅色 / 高对比 / 大字号由 `data-theme`、`data-contrast`、`data-font` 驱动
- 组件在 `src/components/ui.tsx`：AppBar、Page、Sheet、Dialog、Meter、SwitchRow 等
- 字体：正文用系统中文字体，标题用宋体类衬线，避免额外网络字体

## 数据与接口

- 本地数据（预设、对话、消息）在 IndexedDB，库名 `ruxi_react`，首次启动自动写入 6 张预设
- 云端登录/验证码/额度调用现有 FastAPI（`settings.apiBase`，默认 `http://101.43.75.72:8000`）
- 模型对话走 OpenAI 兼容的 `/chat/completions` 流式接口；未配置中转站时使用本地演示回复
- 设置页「获取模型」调用 `/models`，解析 `id` 与 `context_length / max_model_len / top_provider.context_length / meta.n_ctx_train`；选中带上下文的模型会自动写入窗口上限

## 安装为 PWA

`public/` 下已带 `manifest.webmanifest`、Service Worker 与 192/512 图标。部署到 HTTPS 后，在手机浏览器里「添加到主屏幕」即可获得独立图标与全屏启动。

## 下一步

原生 APK 打包建议用 Capacitor：`npx cap init` → `npx cap add android` → 构建 `app-debug.apk`。当前目录尚未生成 `android/`，避免在 UI 未确认前重复打包。
