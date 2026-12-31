# Spada Video

> 短视频脚本 · 分镜 · 字幕工作台 — 输入一个主题，输出可直接开拍的分镜脚本、SRT 字幕与 ffmpeg 合成命令

[![License: MIT](https://img.shields.io/badge/License-MIT-ff4d9d.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-%3E%3D18-3c873a.svg)](https://nodejs.org)
[![Dependencies](https://img.shields.io/badge/dependencies-0-blue.svg)](#快速开始)

![Spada Video 预览](screenshots/preview-video.png)

Spada Video 是一个完全开源的短视频前期工作台：把「写脚本 → 分镜 → 口播 → 字幕 → 出片素材」压缩到同一块画布上。零 npm 依赖、零构建，`node server.js` 即可运行；模型接口地址、密钥、模型名与生成参数全部在界面内配置，可接任意 OpenAI / Anthropic 兼容服务。

## 融合了哪些项目的优点

| 来源 | 借鉴的优点 | 在 Spada Video 中的落地 |
| --- | --- | --- |
| MoneyPrinterTurbo | 文案 → 素材 → 配音 → 字幕的一体化流水线 | 单个工作台完成主题、分镜、时间轴、竖屏预览、导出 |
| AutoClip | 长内容按节奏切片、按段管理 | 镜头卡片 + 可拖拽比例时间轴，逐镜调整时长与字幕 |
| SmartSub | 字幕烧录与时轴对齐 | 自动按镜头时长生成 SRT；导出带 `subtitles` 滤镜的 ffmpeg 烧录命令 |
| VideoLingo | 配音语速与翻译口语化 | 口播/字幕分离编辑，音色与语速可调，支持浏览器实时朗读预览 |
| 同类工具的不足 | 依赖图库、模板同质化 | 不再绑定素材图库：脚本自带的画面描述就是分镜提示；内置带货/口播/探店/剧情反转四套节奏 |

## 功能

- **AI 生成分镜**：填写主题、平台、目标时长、内容风格，一次生成 15–60 秒分镜（每镜含时长、画面描述、口播、屏幕字幕），返回 JSON 自动解析并对总时长做均衡
- **分镜编辑**：增删镜头、修改时长、画面、口播与字幕；卡片与时间轴双向联动
- **竖屏预览**：9:16 canvas 实时渲染字幕、画面提示与进度条，随选中镜头切换
- **口播朗读**：调用浏览器语音合成，可选音色与 0.6×–1.6× 语速
- **导出**：`captions.srt`、`storyboard.md`、`spada-video-project.json`、可复制的 `ffmpeg` 合成命令（concat + 字幕烧录 + BGM 混音）

## 快速开始

```bash
git clone https://github.com/spadaapi/spada-video.git
cd spada-video
node server.js          # 或 npm start
# 打开 http://127.0.0.1:8782
```

要求 Node.js ≥ 18，无任何 npm 依赖。

## 接入外部模型接口

点击右上角 **接口与模型**：

| 配置项 | 说明 | 示例 |
| --- | --- | --- |
| 接口地址 Base URL | 模型服务根地址，可带 `/v1`；只填域名会自动补 `/v1` | `https://spadaapi.com/v1`、`https://api.openai.com/v1`、`https://api.anthropic.com` |
| 协议格式 | OpenAI 兼容（`/chat/completions`）或 Anthropic 兼容（`/messages`） | — |
| API Key | 你的密钥，只保存在本机浏览器 | `sk-…` |
| 模型名称 | 手填或点「拉取模型列表」读取 | `gpt-4o-mini`、`claude-sonnet-4-5`、`deepseek-chat` |
| temperature | 0–2，脚本创意度 | `0.8` |
| top_p | 0.1–1 核采样 | `1.0` |
| 最大输出 tokens | 单次生成上限 | `2048` |
| 系统提示词 | 追加到分镜提示词末尾 | `口播更口语化，每句不超过 14 字` |

也支持 `.env` 提供默认值（复制 `.env.example` 为 `.env`，密钥不写入代码仓库）：

```ini
PORT=8782
DEFAULT_BASE_URL=https://spadaapi.com/v1
DEFAULT_API_KEY=
DEFAULT_MODEL=gpt-4o-mini
DEFAULT_API_STYLE=openai
```

未配置接口时，界面使用内置演示脚本与本地逻辑，所有编辑、预览、导出功能照常可用。

## 导出说明

- **SRT**：按镜头时长累加生成，可直接上传到剪辑软件或播放器
- **ffmpeg 命令**：包含 `clips.txt`（concat 列表）、字幕烧录样式与 BGM 混音参数；把每镜对应的 `shot01.mp4…`、`voiceover.wav`、`bgm.mp3` 放在同目录执行即可输出 `out-<平台>.mp4`

## 目录结构

```
spada-video/
├── server.js              # 零依赖静态服务 + /api/chat /api/models 代理
├── public/
│   ├── index.html
│   ├── style.css
│   ├── app.js             # 分镜编辑、时间轴、canvas 预览、导出
│   └── assets/
├── screenshots/
└── package.json
```

## 开源协议

[MIT](LICENSE) © 2026 spadaapi。项目中的 spadaapi 标志仅用于标识项目来源。
