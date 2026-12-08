# Floating Outline

一个 Obsidian 插件：把右侧边栏的大纲变成悬浮小窗显示。

## 功能

- **常驻悬浮面板**：打开笔记时在编辑区右上角显示大纲面板，按住标题栏可拖拽到任意位置，位置自动记忆。
- **点击跳转**：点击标题跳转到正文对应位置（支持编辑模式与阅读模式）。
- **滚动跟随**：滚动正文时自动高亮当前所在标题，大纲自动滚动跟随。
- **层级折叠**：点击标题前的箭头折叠/展开子标题，支持一键全部折叠/展开，折叠状态按笔记记忆。
- **搜索过滤**：面板内搜索框按关键字过滤标题，Esc 清空。
- **收起为悬浮球**：点击面板右上角「−」收起为小圆钮，点击圆钮恢复。
- **自动隐藏原生大纲**：启用时移除右侧边栏原生大纲面板，禁用插件时自动恢复（可在设置中关闭）。

## 使用

- 左侧 Ribbon 图标或命令面板「显示/隐藏悬浮大纲」可切换面板显示。
- 设置页可开关「自动隐藏原生大纲」、重置面板位置。

## 开发

```bash
pnpm install
pnpm dev      # 监听构建
pnpm build    # 类型检查 + 生产构建
pnpm lint     # ESLint 检查
```

构建产物为 `main.js`，连同 `manifest.json`、`styles.css` 复制到 vault 的 `.obsidian/plugins/floating-outline/` 目录后，在 Obsidian 设置 → 第三方插件中启用。

## 安装（手动）

1. 下载 Release 中的 `main.js`、`manifest.json`、`styles.css`。
2. 放入 `<vault>/.obsidian/plugins/floating-outline/`。
3. 在 Obsidian 设置 → 第三方插件中启用 Floating Outline。