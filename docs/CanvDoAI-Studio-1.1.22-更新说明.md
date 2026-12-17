# CanvDoAI Studio 1.1.22

## 从模型到费用

打开左侧「API 报价」，搜索模型 ID，选择视频、图片或计费单位。选中模型后输入输出秒数、参考视频总秒数、图片张数或 Token 数，就能并排比较各档费用。试算在本机完成，不会提交生成任务，也不会修改 API 设置。

本版收录 [HooksAI 模型广场](https://hooksai.top/pricing) 2026-12-17 默认分组的公开报价，涵盖 28 个视频模型、32 个图片模型。550 档报价中，66 档按秒、464 档按张、20 档按百万 Token 计费。[下载 Excel 报价表](https://github.com/chenmohan3253-png/canvdoai-studio/releases/download/v1.1.22/CanvDoAI-Studio-1.1.22-HooksAI.xlsx)

- 例子　`doubao-seedance-2-5` 720p 输出 10 秒、参考视频 3 秒，预估 ¥6.52。相近名称、不同后缀的模型可能使用不同价格。
- 4 条仅列倍率的线路单独标注。`wan-3.0-k` 480p 参考视频输入费的[公开计费公式](https://hooksai.top/api/pricing)折合 ¥0.12/秒，模型说明写 ¥0.065/秒。带参考视频时软件提示「请核价」，不展示确定合计。
- 价格随版本更新。模型可用性、会员折扣和实际扣费以所选服务商及账单为准。

## 短剧工作台和 MCP

从 1.1.20 升级的用户可在「创作画布」按项目管理全剧、按集拆镜、绑定审核通过的角色素材、调整镜头顺序和连播批注。旧画布由用户选择是否绑定集号。审稿、AI 拆镜和运行生成节点需另行确认，可能产生费用。完整公司 Skill 单独安装。[短剧工作台使用说明](https://github.com/chenmohan3253-png/canvdoai-studio/blob/v1.1.22/docs/CanvDoAI-Studio-1.1.21-更新说明.md)

本机 MCP 现有 32 项工具，新增 `get_drama_board` 与 `update_drama_board`。`get_public_prices` 支持按完整模型 ID、类别和单位查询，例如 `{"model":"wan-3.0"}`。全量读取请按 `nextOffset` 翻页。旧版积分和码率字段已移除。升级后重开软件并刷新 MCP 连接。[MCP 调用说明](https://github.com/chenmohan3253-png/canvdoai-studio/blob/v1.1.22/docs/CanvDoAI-MCP-调用说明.md)

## 安装

适用于 Windows 10/11 x64。保存当前工作后关闭旧版，再运行同页的 Setup.exe。此桌面集成测试版尚未签名，建议先核对同页 SHA-256 文件。安装包内置 FFmpeg、FFprobe 和本机 MCP 运行时。
