# SillyTavern JSONL 可视化

把 SillyTavern 导出的 `.jsonl` 对话记录转换为左右分栏的聊天前端，并支持一键导出聊天区域为长图。

## 使用

```bash
npm install
npm run dev
```

打开终端显示的本地地址后，拖入或选择 `.jsonl` 文件即可预览。页面会在浏览器端解析文件，不会上传聊天记录。

## 功能

- 识别 SillyTavern JSONL：首行元数据、后续消息行。
- 按 `is_user` 自动区分右侧用户消息和左侧角色消息。
- 渲染 Markdown，并保留常见安全 HTML，如 `details`、`summary`、`font`。
- 自动移除 `<think>...</think>` / `<Think>...</Think>` 和“摘要”折叠块。
- 支持移动端和桌面端响应式布局。
- 一键保存聊天记录区域为 PNG 长图。
