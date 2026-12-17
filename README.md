# CanvDoAI Studio

CanvDoAI Studio 是一个 Windows 桌面端 AI 视频创作工作室，提供创作画布、一键成片、视频重制、素材管理、断点恢复、音轨审查、字幕合成与工程导出。

本仓库仅包含桌面客户端和通用 API 适配层，不包含任何生产 API Key、计费后台、企业授权服务或官方托管接口。CanvDoAI 名称和 Logo 不包含在源码许可证授权范围内。

## Windows 桌面集成测试版下载

- [下载 CanvDoAI Studio 1.1.22 安装包](https://github.com/chenmohan3253-png/canvdoai-studio/releases/download/v1.1.22/CanvDoAI-Studio-1.1.22-Setup.exe)
- [下载 SHA-256 校验文件](https://github.com/chenmohan3253-png/canvdoai-studio/releases/download/v1.1.22/CanvDoAI-Studio-1.1.22-Setup-SHA256.txt)
- [查看 1.1.22 发布说明](https://github.com/chenmohan3253-png/canvdoai-studio/releases/tag/v1.1.22)

1.1.22 定位为 Windows 10/11 x64 **桌面集成测试版**。发布工作流生成的安装包内置 FFmpeg/FFprobe 和本机 MCP 所需运行时，不需要另外安装 Node.js、Python 或本地大模型。当前安装包尚未进行企业代码签名，Windows SmartScreen 可能显示“未知发布者”；请确认下载来源为本仓库并核对同一 Release 页面提供的 SHA-256。软件安装后可直接打开，但 AI 生成需要在“API 接口设置”中填写有效接口和密钥。全量真实供应商、干净 Windows 安装/升级与跨机器验收尚未完成，不应把测试版理解为所有 API 和全部工作流均已生产验收。

## 功能

- 节点式创作画布、独立项目与同项目素材联动
- 剧本解析、角色场景定妆、分镜规划与分镜图
- 视频候选版本、作者采用/重做与断点续作
- 画布、一键成片与视频重制的首帧、尾帧和有序多参考素材输入；按当前模型能力在提交前阻止不兼容组合
- 从项目已归档视频提取实际解码尾帧，并建立下一镜头首帧续接工作流
- 远端视频长时间排队、临时查询或下载失败时保存原任务 ID，继续查询并自动收片，避免把等待误判为需要重生成
- 长视频拆镜、关键帧分析和按镜头重制
- FFmpeg/FFprobe 媒体处理、音轨审查、底部字幕与时间线合成
- 本地加密 API 配置、项目持久化和迁移包
- OpenAI-compatible 文本、图像、视觉和语音接口适配
- Dispatch/Seedance 风格的视频任务接口适配，以及极九 Seedance 2.5 指定模型协议适配
- Wan 3.0 异步视频任务适配；本机 MCP 提供 32 项短剧工作台、创作画布、项目素材、预检、原任务收片及受限维护工具，并只在费用授权后运行节点。MCP 不等于已经控制一键成片、视频重制和全部平台页面
- 短剧工作台支持分集、审稿与拆镜、角色素材绑定、镜头排序和连播批注
- “API 报价”支持按模型、分类和计费单位筛选，试算不会提交生成任务
- 内置“购买 API / 联系我们”页面、官方微信二维码和接口设置购买入口

## 下载后如何使用

1. 安装 Windows 版 CanvDoAI Studio。普通安装包用户不需要安装 Node.js、Python、本地大模型或独立显卡环境。
2. 打开左侧“API 接口设置”，依次配置剧本/文本、图片/分镜、视频生成；需要原片分析时再配置视觉模型，需要台词核验时配置语音转写。
3. 每项配置先“保存”，再点击对应的测试按钮读取模型。测试成功只代表接口目录可访问，第一次生成建议用 1～2 个镜头、低分辨率进行小额验收。
4. 左侧“项目”统一查看一键成片、创作画布与视频重制项目，并可进入对应作品；三类数据保留原有独立存档，不会因名称相同而混合。“AI 一键成片”用于从剧本推进到分镜和成片；“创作画布”请先新建或选择项目，再在该项目里创建节点式工作流；“视频重制”用于导入原片、拆镜、分析和逐镜头重做。
5. 左侧“API 报价”可查询 HooksAI 视频与图片模型公开价并试算；“购买 API / 联系我们”可以放大或保存官方微信二维码。
6. 如需用 Codex 控制画布，按[本机 MCP 连接说明](docs/Codex-MCP-连接.md)配置；没有 Codex 环境也可直接在软件界面操作。

更完整的操作、断点恢复和错误处理见[完整中文使用手册](docs/完整使用手册.md)。

## 模型 API 参考报价

本版内置 [HooksAI 模型广场](https://hooksai.top/pricing) 2026-12-17 默认分组的人民币报价，覆盖 28 个视频模型、32 个图片模型，共 550 档。打开「API 报价」，搜索完整模型 ID，按秒、张或 Token 数输入用量，即可对比不同规格和计费条件下的费用。

| 模型 ID | 规格及条件 | 参考单价 |
| --- | --- | --- |
| `wan-3.0` | 720p | ¥0.20/秒 |
| `doubao-seedance-2-5` | 720p | ¥0.604/秒，参考视频另计 ¥0.16/秒 |
| `seedance-2.5-g-token` | 720p，有参考视频 | ¥24.36/百万 Token |
| `ideogram-4.0` | 默认 1:1 | ¥0.14/张 |

例如 `doubao-seedance-2-5` 的 720p 视频生成 10 秒，参考视频 3 秒，预估费用为 10 × 0.604 + 3 × 0.16 = **¥6.52**。模型名称相近时请核对完整 ID。4 条只给倍率的线路未列固定单价。`wan-3.0-k` 的 480p 参考输入费在公式和说明中存在差异，带参考视频请先核价。

此表随版本更新。查询和试算不切换接口，不校验密钥权限。实际可用性、优惠和扣款以所选服务商为准。

[下载 Excel 版对外报价表](docs/CanvDoAI-API对外客户报价表.xlsx)

## 扫码联系客服

购买或测试剧本、图片、分镜、视频、视觉分析和语音 API，可使用微信扫描下方二维码，或发送邮件至 **chenmomo3253@gmail.com**。添加时建议备注“API购买”或“工作室部署”。请勿通过公开 Issue 提交 API Key、账号密码或客户素材。

<img src="src/assets/canvdoai-wechat-contact.png" alt="CanvDoAI 官方微信二维码" width="360" />

## 开发

需要 Node.js 20+ 和 Windows 10/11 x64。

```bash
npm install
npm run typecheck
npm test
npm run build
npm start
```

接口地址和 Key 必须由使用者在桌面端“API 接口设置”中填写。仓库中的 `example.com` 地址仅为占位符，不能直接生成内容。

## 使用文档

- [完整中文使用手册](docs/完整使用手册.md)：安装、首次配置、接口协议、画布、一键成片、视频重制、断点恢复、备份与故障处理
- [视频重制本地化部署](docs/视频重制本地化部署.md)：安装包用户是否需要插件、源码构建所需 FFmpeg/FFprobe、可选 PySceneDetect 和验证方法
- [视觉模型自动检测](docs/视觉模型自动检测使用说明.md)：视觉模型读取、实测与错误解释
- [长视频视觉分析与断点恢复](docs/长视频视觉分析与断点恢复说明.md)：拆镜、抽帧、批次分析和恢复机制
- [Codex 本机 MCP 连接](docs/Codex-MCP-连接.md)：安装路径、配置、工具权限和软件重启后的连接恢复
- [1.1.11 更新说明](docs/CanvDoAI-Studio-1.1.11-更新说明.md)：项目隔离、MCP 新工具、验证范围与已知边界
- [1.1.12 更新说明](docs/CanvDoAI-Studio-1.1.12-更新说明.md)：三模块统一项目目录与重制批次直达
- [1.1.13 更新说明](docs/CanvDoAI-Studio-1.1.13-更新说明.md)：创作画布项目删除、恢复与 MCP 项目管理
- [1.1.14 更新说明](docs/CanvDoAI-Studio-1.1.14-更新说明.md)：大参考图上传修复、网络重试与上传失败提示
- [1.1.15 更新说明](docs/CanvDoAI-Studio-1.1.15-更新说明.md)：总素材库与项目子库、镜头归属核验及 MCP 扩展
- [1.1.16 更新说明](docs/CanvDoAI-Studio-1.1.16-更新说明.md)：修复云端 FFmpeg 下载地址并重新发布安装包
- [1.1.17 更新说明](docs/CanvDoAI-Studio-1.1.17-更新说明.md)：视频请求只读预检、路由能力上限与提示词规则调整
- [1.1.19 更新说明](docs/CanvDoAI-Studio-1.1.19-更新说明.md)：按接口和模型配置提示词上限、完整保留视频提示词、明确拒绝状态及素材格式修复
- [1.1.22 更新说明](docs/CanvDoAI-Studio-1.1.22-更新说明.md)　HooksAI 模型报价、用量试算、MCP 分页查价及短剧工作台
- [1.1.21 更新说明](docs/CanvDoAI-Studio-1.1.21-更新说明.md)　短剧工作台、分集镜头表、角色素材绑定、连播批注及 MCP 剧集读写
- [1.1.20 更新说明](docs/CanvDoAI-Studio-1.1.20-更新说明.md)：区分只读预检与实际提交、历史错误与新任务
- [MCP 视频生成与状态判断](docs/MCP-视频生成与状态判断.md)：项目接续、素材上传时机、真实回执与防重复生成
- [MCP 调用说明](docs/CanvDoAI-MCP-调用说明.md)：在其他 Codex 项目中连接本机软件、32 项工具的用途和安全边界
- [分层素材库与 MCP 归档](docs/素材库分层与MCP归档.md)：总库、项目库、镜头标签及跨项目显式引用
- [跨任务 MCP 使用说明](docs/CanvDoAI-跨任务使用说明-1.1.14.md)：可复制到另一项 Codex 任务的安全操作指令
- [内置工作流模板](docs/内置工作流模板-1.1.0.md)：各模板的节点、连线与适用场景
- [发布验收标准](docs/发布验收标准.md)：哪些能力已自动验证，哪些必须使用真实供应商接口验收

如果只想使用软件而不参与开发，请从 GitHub Releases 下载 Windows 安装包，安装后按照[“五分钟开始使用”](docs/完整使用手册.md#五分钟开始使用)完成 API 配置。安装包与源码必须使用相同版本号。

## 视频重制需要下载什么插件

- **直接安装 1.1.22 桌面集成测试版的用户：不需要另外下载媒体插件。** 发布安装包应已经内置 FFmpeg/FFprobe，负责媒体探测、拆镜、抽帧、转码、音轨处理、字幕和合成。
- **从 GitHub 源码构建的开发者：需要自行准备 FFmpeg/FFprobe。** 从 [FFmpeg 官方下载页](https://ffmpeg.org/download.html)选择符合自身分发许可要求的 Windows 构建，把 `ffmpeg.exe`、`ffprobe.exe` 及许可证材料放入 `vendor/ffmpeg/`。
- **视觉分析不是本地插件。** 原片人物、场景、动作和构图分析需要在软件“API 接口设置”中配置支持图片输入的 OpenAI-compatible 视觉接口。
- **PySceneDetect 是可选服务器增强项，不是当前客户端必装项。** 若工作室要在分析服务器提高复杂转场检测效果，可评估 [PySceneDetect](https://github.com/Breakthrough/PySceneDetect)；接入前仍需要实现服务器适配器，不能仅安装后就认为客户端已经调用。

完整目录结构、部署命令、许可提醒和验收步骤见[视频重制本地化部署说明](docs/视频重制本地化部署.md)。

## FFmpeg

源码测试和打包需要在 `vendor/ffmpeg/` 放置 `ffmpeg.exe`、`ffprobe.exe` 及其许可证。仓库不分发这两个二进制文件，使用者需要自行选择符合其分发场景的 FFmpeg 构建并履行对应 LGPL/GPL 义务。

## 验证

截至 2026-11-01，`npm run typecheck` 已通过，全量自动测试为 58 个测试文件、428 项测试全部通过。自动化覆盖状态机、画布拓扑、候选版本、断点恢复、防重复提交、媒体切镜、首尾帧与参考素材契约、音轨、字幕、时间线合成及导出。真实供应商生成、干净 Windows 安装/升级和跨机器验收仍取决于实际配置、模型、额度和接口兼容性，尚不能由模拟测试替代。

## 许可证

源代码按 GNU Affero General Public License v3.0 or later 发布，详见 [LICENSE](LICENSE)。第三方组件许可见 `docs/third-party-notices/`。

安全问题请按 [SECURITY.md](SECURITY.md) 私下报告，不要在公开 Issue 中提交 API Key、客户素材或个人信息。

## Code signing policy

本项目正在申请由 SignPath Foundation 提供证书的免费开源代码签名。申请及后续签名只覆盖从本公开仓库、官方版本标签和受控 GitHub Actions 工作流生成的正式发布物。

- [代码签名政策](CODE_SIGNING_POLICY.md)
- [隐私政策](PRIVACY.md)
- Free code signing provided by SignPath.io, certificate by SignPath Foundation
