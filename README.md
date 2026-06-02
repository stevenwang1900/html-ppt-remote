# html-ppt-remote

**纯 HTML 全屏幻灯片 + 局域网手机遥控** — 翻页、触控模拟鼠标、语音输入文字。

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

English summary below.

---

## 功能

| 模式 | 说明 |
|------|------|
| **翻页** | 手机按钮 / 左右滑动 → 控制笔记本浏览器幻灯片上一页、下一页 |
| **触控** | 手机触控板映射屏幕坐标 → 移动光标、点击按钮与输入框 |
| **语音** | 输入框聚焦后 → 手机语音识别 → 文字填入笔记本浏览器 |

右侧二维码扫码即可连接（需同一 Wi‑Fi）。

## 快速开始

```bash
git clone https://github.com/stevenwang1900/html-ppt-remote.git
cd html-ppt-remote
npm install
npm run dev
```

1. 笔记本打开 **http://localhost:8080**
2. 终端会打印手机遥控地址，或扫描页面右侧二维码
3. 手机打开遥控页 → 切换「翻页 / 触控」Tab

### 国内网络（已配置镜像）

| 类型 | 说明 |
|------|------|
| **npm** | 根目录 `.npmrc` 使用 [npmmirror](https://npmmirror.com)，`npm install` 自动走国内源 |
| **字体 CDN** | `public/index.html` 使用 [fonts.loli.net](https://fonts.loli.net)（Google Fonts 国内镜像） |

克隆后若曾用国外源安装过依赖，建议重装：

```bash
rm -rf node_modules package-lock.json
npm install
```

### 单独启动

```bash
npm run slides   # 仅幻灯片静态服务 :8080
npm run remote   # 仅遥控中继服务   :3099
```

## 项目结构

```
html-ppt-remote/
├── public/
│   ├── index.html           # 示例幻灯片（可替换为你的 PPT）
│   └── remote-receiver.js   # 浏览器端接收器（嵌入任意 HTML 页面）
├── remote/
│   └── remote.html          # 手机遥控 UI
└── server/
    ├── static.mjs           # 静态文件服务
    ├── remote.mjs           # 遥控命令中继
    └── dev.mjs              # 同时启动两者
```

## 集成到自己的 HTML

```html
<script src="/remote-receiver.js"></script>
<script>
RemoteControl.create({
  api: 'http://127.0.0.1:3099',
  onPage(key) {
    if (key === 'next') nextSlide();
    if (key === 'prev') prevSlide();
  },
  syncState: () => ({ page: currentIndex, total: slideCount })
}).start();
</script>
```

`remote-receiver.js` 会自动处理 **pointer**（移动/点击）和 **input**（文字注入）事件；你只需在 `onPage` 里实现翻页逻辑。

### 命令协议

手机 → `POST /ctrl/events`：

```json
{
  "events": [
    { "type": "page", "key": "next" },
    { "type": "pointer", "action": "click", "x": 0.5, "y": 0.3 },
    { "type": "input", "text": "你好", "mode": "append" }
  ]
}
```

幻灯片页轮询 `GET /getCmd` 获取 `{ "events": [...] }` 并执行。

## 环境变量

| 变量 | 默认 | 说明 |
|------|------|------|
| `SLIDES_PORT` | `8080` | 幻灯片静态服务端口 |
| `SLIDES_HOST` | `127.0.0.1` | 幻灯片绑定地址 |
| `REMOTE_CTRL_PORT` | `3099` | 遥控中继端口 |
| `REMOTE_CTRL_HOST` | `0.0.0.0` | 遥控绑定地址（需 LAN 访问） |

## URL 参数

幻灯片页：

- `?remote=http://127.0.0.1:3099` — 指定遥控 API 地址
- `?no-remote` — 禁用遥控

## 注意事项

- 手机与笔记本需在同一局域网
- iOS 语音识别需授权麦克风；部分版本在 HTTP 局域网下可能受限，请用遥控页文本框键盘输入
- React/Vue 受控输入框已通过 native value setter 兼容
- 国内用户：`npm install` 无需额外配置，已包含 `.npmrc`

---

## English

Standalone **HTML slide deck** with **LAN phone remote**: page flip, touch pointer, voice-to-text into focused inputs. No React/Vue required for the deck itself.

```bash
npm install && npm run dev
# Laptop: http://localhost:8080
# Phone: scan QR code (same Wi‑Fi)
```

Replace `public/index.html` with your own slides and embed `remote-receiver.js` to reuse the remote stack.

## License

MIT © [stevenwang1900](https://github.com/stevenwang1900)
