# C01 HeroUI Toast

## 身份与来源

| 项目 | 内容 |
| --- | --- |
| 组件名 | `Toast`（含 `Toast.Provider`、`Toast.Indicator`、`Toast.Content`、`Toast.CloseButton`） |
| 来源库 | HeroUI（原 NextUI） |
| 作者 | HeroUI `<support@heroui.com>` |
| 页面 | https://heroui.com/en/docs/react/components/toast |
| 源码 | https://github.com/heroui-inc/heroui/tree/v3/packages/react/src/components/toast |
| 版本 | `@heroui/react` 3.2.9；仓库 `v3` 分支快照 `6c75c9c64d93325548f2c2affa98aa404bceba37` |
| 许可 | Apache-2.0 |
| 技术栈 | React 19、React Aria Components、Tailwind 4、`@heroui/styles` |
| 关键依赖 | `react-aria`、`react-aria-components`、`@heroui/styles`、`tailwind-variants` |
| 免费状态 | 公开源码和免费文档页，未发现付费门槛 |

## 状态矩阵

| 能力 | 结果 | 说明 |
| --- | --- | --- |
| success | 有 | `variant="success"` |
| info | 有替代 | `accent`/默认信息图标；语义上可作为 info 映射 |
| warning | 有 | `variant="warning"` |
| error | 有 | `variant="danger"` |
| loading | 有 | Promise/loading 示例 |
| 堆叠 | 有 | 默认最多显示 3 条，其余隐藏排队 |
| 关闭 | 有 | `Toast.CloseButton` |
| 展开 | 有 | Expanded Stack 示例；悬停/聚焦展开栈 |
| 按类型分组 | 无 | 每条 toast 独立，不提供类型组摘要和组内消息列表 |
| 悬停/聚焦暂停 | 有 | React Aria toast 行为 |
| 触屏 | 有 | 响应式栈和按钮 |
| 减少动态 | 有 | CSS `motion-reduce:transition-none`，源码注释明确要求覆盖顺序 |

## 可访问性实测

浏览器实测单条 toast 为：

- 区域：`data-slot="toast-region"`，`role="region"`，`aria-label="1 个通知。"`
- 单条：`role="alertdialog"`，`aria-modal="false"`，`tabindex="0"`
- 内容：`role="alert"`，`aria-atomic="true"`
- 关闭按钮：有可访问名称“关闭”
- 页面文档：明确列出 `Alt+T` 聚焦 toast，`F6` 可进入 React Aria landmark，Esc 折叠/关闭

浏览器证据：`heroui-toast-single.png`、`heroui-toast-expanded.png`、`heroui-toast-page.png`。

实测连续触发三次后，悬停前镜头部 toast，三条卡片由压缩状态展开为 460×64px 的纵向列表，前后间隔 12px；展开后三条都可键盘聚焦，折叠时未露出的后层为 `tabindex=-1`，符合栈式通知的焦点管理。

## 原样保真注意点

- 能保留的：DOM 结构、网格布局、栈偏移、缩放、关闭按钮、动作按钮、指示器、变体、键盘焦点、减少动态。
- 不能直接保留到项目：
  - 项目是 Vue 3，HeroUI 是 React 19，必须重写才能接入。
  - HeroUI 3.2.9 的 peer dependency 明确要求 `tailwindcss >= 4.0.0`，项目实际为 3.4.19。
  - 默认顶部位置是 `top: 16px`；项目要求顶栏 64px 下方，需要非配色定位调整。
  - 没有按类型分组的通知中心结构。

## Vue 3 接入结论

不能原样接入。可以把它当作“状态矩阵、ARIA 和顶部位置”的功能参照，但不能把 React 源码翻译成 Vue 后仍称为原样复制。

## 许可结论

Apache-2.0 允许在桌面应用中使用和修改，但分发修改后的源码需要保留许可证和归属声明。许可本身不是阻碍，阻碍是框架和 Tailwind 大版本不兼容。

## 评分

| 维度 | 分数 | 理由 |
| --- | ---: | --- |
| 视觉原创性 25 | 21 | 克制、干净的系统级 toast；不是模板换色，但没有强烈独有视觉 |
| 制作精度 25 | 24 | 网格、栈偏移、内容交换、按钮位置和状态都完整 |
| 交互与动效 20 | 18 | 栈展开、进入退出、状态图标切换完整 |
| 页面契合 15 | 13 | 原生 `top-end` 与 T008 最接近，但默认距顶 16px、宽度 460px，且无分组 |
| 可用性与可访问性 10 | 9 | alert 语义、焦点、热键、Esc、减少动态完整；所有消息都用 role alert 略强 |
| 技术与许可 5 | 2 | Apache-2.0 可接受，但 React 19 + Tailwind 4 与项目严重不兼容 |
| 总分 | **87** | 状态齐全，但硬门槛失败 |
