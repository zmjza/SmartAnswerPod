# T008 全局消息通知 / Toast 组件选型证据

## 一句话结论

十来源里没有一个同时满足“Vue 3 原样接入、四类消息、按类型堆叠/展开、顶栏下右上角、键盘焦点可见、减少动态”这几项硬要求的合格候选，因此本轮不能诚实地说“已选好组件”，应明确报告缺口，不能靠自绘补齐。

## 任务边界

- 只研究 `system` 层反馈组件，不修改业务源码。
- 证据目录：`liran_docs/evidence/T008-components/`。
- 未修改 `src/`、`electron/`、`tests/`、`package.json`。
- 评分只用于比较质量，不等于通过硬门槛。

## 候选排序

排序优先看 T008 实际需求，再看总分。三项都只可作为设计或实现参照，不能按当前来源直接落地。

| 排名 | 候选 | 总分 | 最强项 | 不能落地的原因 |
| --- | --- | ---: | --- | --- |
| 1 | [HeroUI Toast](./C01-HeroUI-Toast.md) | 87/100 | 四类变体、顶部右侧位、键盘与 ARIA 最完整 | React 19 + Tailwind 4，项目是 Vue 3 + Tailwind 3.4；且没有按类型分组 |
| 2 | [Arc Toast Stack](./C02-Arc-Toast-Stack.md) | 87/100 | 堆叠、展开、图标/文本变形、减少动态最完整 | React；只支持底部定位；错误消息仍是 `aria-live=polite` |
| 3 | [Vue Bits Swipe Toast](./C03-Vue-Bits-Swipe-Toast.md) | 80/100 | 唯一 Vue 3 原生候选，倒计时熔断线和下滑关闭有辨识度 | 无按类型分组、无原生四类语义、键盘焦点不可见、错误无 `role=alert` |

HeroUI 与 Arc 同为 87 分；HeroUI 因具备原生 `top-end` 位和内容 `role=alert`，在 T008 的页面与可访问性匹配上优先。

## 评分

| 候选 | 视觉原创性 25 | 制作精度 25 | 交互与动效 20 | 页面契合 15 | 可用性与可访问性 10 | 技术与许可 5 | 总分 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| HeroUI Toast | 21 | 24 | 18 | 13 | 9 | 2 | **87** |
| Arc Toast Stack | 23 | 24 | 20 | 10 | 8 | 2 | **87** |
| Vue Bits Swipe Toast | 21 | 22 | 18 | 9 | 6 | 4 | **80** |

## 硬门槛矩阵

| 检查项 | HeroUI Toast | Arc Toast Stack | Vue Bits Swipe Toast |
| --- | --- | --- | --- |
| Vue 3 原样接入 | 否，React | 否，React | 是，Vue 3 单文件 |
| success/info/warning/error | 是 | 是 | 需通过图标和颜色槽自行映射，不是原生类型 |
| 堆叠 | 是 | 是 | 多个 inline 实例可纵向排列 |
| 关闭 | 是，显式关闭按钮 | 是，显式关闭按钮 | 是，需开启 `closeButton` |
| 展开 | 是，堆叠展开 | 是，悬停/聚焦扇形展开 | 否，只有列表自然排列 |
| 按类型分组、显示数量、展开组内全部消息 | 否 | 否 | 否 |
| 顶栏下右上角 | 有 `top-end`，但默认距顶 16px，需非配色偏移调整 | 否，只有底部位置 | 否，默认底部右侧或 inline |
| 键盘焦点可见 | 是 | 是 | 否，实测 `outline-style: none` |
| Esc / 热键 | 是，`Alt+T`、Esc | 是，`Alt+T`、Esc | 是，Esc；无热键 |
| 错误使用 alert 语义 | 是，内容 `role=alert` | 否，区域仅 `aria-live=polite` | 否，卡片固定 `role=status` |
| `prefers-reduced-motion` | 是 | 是 | 是，实测转换为静态最终态 |
| 触屏 | 是 | 是，滑动关闭和点按展开 | 是，下滑关闭 |
| 许可可嵌入桌面应用 | 是，Apache-2.0 | 是，MIT | 是，但有 Commons Clause 限制 |
| 结论 | 不合格，框架与 Tailwind 大版本不兼容 | 不合格，框架和定位不兼容 | 不合格，状态和可访问性不完整 |

## 其他来源的排除记录

| 来源 | 条目 | 排除原因 |
| --- | --- | --- |
| Watermelon UI | [Sonner 1–20](https://ui.watermelon.sh/components/sonner) | 依赖 Sonner 的 React Toaster；免费注册表只给触发按钮示例，不是可原样复制的 Notification Center |
| Ruixen UI | [Notification](https://ruixen.com/docs/components/notification) | 只有 default/success/error，无 info/warning、关闭、展开、键盘、ARIA、减少动态；React |
| Uiverse | [Editorial Toast Notification](https://uiverse.io/uiverse-astronaut/fresh-chicken-71) | 单个 toast，无堆叠、分组、减少动态；只有一种视觉状态，HTML/CSS 虽可进 Vue 但不满足状态矩阵 |
| Bencho | [Toast stack](https://bencho.dev/blocks/toast-stack) | 主要是演示堆叠和悬停扇形展开，未提供完整状态、关闭和分组；React |
| Arc | [Notification center](https://uiarc.dev/components/blocks/notification-center) | 是可打开的收件箱 Popover，不是自动消失的 toast；只有 info/success/warning，没有 error |

## 证据导航

- HeroUI：`heroui-toast-page.png`、`heroui-toast-single.png`、`heroui-toast-expanded.png`、`sources/heroui-toast.tsx.txt`、`sources/heroui-toast.css.txt`
- Arc：`arc-toast-stack-stacked.png`、`arc-toast-stack-expanded.png`、`sources/arc-toast-stack.tsx.txt`、`sources/arc-toast-stack.module.css.txt`
- Vue Bits：`vue-bits-swipe-toast-visible.png`、`vue-bits-swipe-toast-three.png`、`vue-bits-swipe-toast-focus.png`、`vue-bits-swipe-toast-reduced-motion.png`、`sources/vue-bits-swipe-toast.vue.txt`
- Tailwind 3.4 兼容性：`tailwind-compat/probe.html`、`tailwind-compat/input.css`、`tailwind-compat/output.css`

## 建议

1. 不建议在 T008 中直接接入 HeroUI、Arc、Watermelon 或 Ruixen 的 React 源码，也不建议翻译成 Vue，因为这会违反来源保真。
2. 不建议把 Vue Bits Swipe Toast 当成完整通知中心使用；它最多只能作为单个 toast 的视觉来源，而且当前键盘焦点和错误语义不达标。
3. 若必须继续 T008，应先向用户报告“十来源中没有 Vue 原生、四类分组通知的合格条目”这一缺口，再决定是否扩大来源范围或调整需求；不能把自绘分组壳说成来源组件。
