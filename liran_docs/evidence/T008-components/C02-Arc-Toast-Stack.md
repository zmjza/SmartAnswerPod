# C02 Arc Toast Stack

## 身份与来源

| 项目 | 内容 |
| --- | --- |
| 组件名 | `ToastStack` / `ToastStackProvider` / `useToastStack` |
| 来源库 | Arc UI |
| 作者 | Elia Kuratli |
| 页面 | https://uiarc.dev/components/toast-stack |
| 源码 | https://uiarc.dev/r/toast-stack.json |
| 版本 | 免费注册表快照 2026-12-13；仓库 `main` 快照 `8302b52ed9dc79ae7ca699b158a98dfdf09656f7`；包版本为 `0.0.0`，站点未给组件独立版本号 |
| 许可 | MIT，Copyright (c) 2026 Elia Kuratli |
| 技术栈 | React 19、`motion/react`、`lucide-react`、CSS Modules |
| 关键依赖 | `motion`、`lucide-react` |
| 免费状态 | 注册表 `meta.tier = "free"` |

## 状态矩阵

| 能力 | 结果 | 说明 |
| --- | --- | --- |
| success | 有 | `type="success"` |
| info | 有 | `type="info"` |
| warning | 有 | `type="warning"` |
| error | 有 | `type="error"` |
| loading | 有 | `type="loading"` |
| 堆叠 | 有 | 默认最多显示 3 条，后面压暗、缩小、只露边 |
| 关闭 | 有 | 每条右侧关闭按钮，可逐条或全部关闭 |
| 展开 | 有 | 悬停/聚焦/点按后扇形展开成列表 |
| 按类型分组 | 无 | 每条独立，不提供按类型汇总、数量徽标和组内展开 |
| 悬停/聚焦暂停 | 有 | 展开、拖动、页面隐藏时暂停计时 |
| 触屏 | 有 | 点按展开，右滑关闭，左滑橡皮筋回弹 |
| 减少动态 | 有 | `useReducedMotion`，位置直接跳变，仅短淡入淡出 |

## 可访问性实测

- 区域：`aria-label="Northwind notifications (Alt+T)"`，`aria-live="polite"`，`aria-relevant="additions text"`，`aria-atomic="false"`。
- 每种消息都有屏幕阅读器前缀，例如 `Error:`、`Warning:`、`Info:`、`Success:`。
- 实测 `Alt+T` 把焦点移入堆栈，堆栈展开，焦点落在可操作按钮上，按钮有 2px 可见焦点轮廓。
- 键盘操作：`Alt+T` 聚焦，Tab 在动作和关闭按钮间移动，Esc 关闭当前 toast。
- 触屏：点按展开，右滑关闭。
- 实测 DOM：`arc-toast-stack-stacked.png`、`arc-toast-stack-expanded.png`。

## 原样保真注意点

- 能保留的：`section > ol > li` 结构、图标、标题/描述、动作、关闭、栈的 14px 露边、0.05 缩放、弹簧展开、滑动、减少动态。
- 不能直接保留到项目：
  - React 源码和 `motion/react` 必须翻译成 Vue，属于框架改写。
  - 位置只支持 `bottom-right`、`bottom-center`、`bottom-left`，没有顶栏下右上角。
  - 错误消息仍在 `aria-live="polite"` 区域，没有独立 `role="alert"`。
  - 没有按类型分组。

## Vue 3 接入结论

不能原样接入。它是目前最强的堆叠和动效参照，但不是 Vue 组件，也不能把 ToastStack 结构改写成现有项目组件后仍称为来源原样。

## 许可结论

MIT 允许商业使用、修改和分发，保留版权和许可声明即可。许可本身没问题，阻碍是 React 框架和底部定位。

## 评分

| 维度 | 分数 | 理由 |
| --- | ---: | --- |
| 视觉原创性 25 | 23 | 边缘堆叠、扇形展开、图标/文本变形有清楚记忆点 |
| 制作精度 25 | 24 | 尺寸、层叠、关闭、动作、窄屏和触屏细节完整 |
| 交互与动效 20 | 20 | 进入、展开、滑动、更新、减少动态都完整 |
| 页面契合 15 | 10 | 宽度 360px 合适，但只有底部定位，且无类型分组 |
| 可用性与可访问性 10 | 8 | 焦点、热键、触屏、减少动态强；错误只 polite |
| 技术与许可 5 | 2 | MIT 可接受，但 React 源码无法原样进 Vue |
| 总分 | **87** | 最强的视觉/动效参照，硬门槛失败 |
