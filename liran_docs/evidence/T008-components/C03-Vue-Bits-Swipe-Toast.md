# C03 Vue Bits Swipe Toast

## 身份与来源

| 项目 | 内容 |
| --- | --- |
| 组件名 | `SwipeToast` |
| 来源库 | Vue Bits |
| 作者 | David Haz |
| 页面 | https://vue-bits.dev/micro/swipe-toast |
| 源码 | https://vue-bits.dev/r/SwipeToast.json |
| 版本 | 注册表快照 2026-12-13；仓库 `main` 快照 `2c2abc6e78f3e98df22e62e99e04d1be8cbdcb16`；包版本为 `0.0.0` |
| 许可 | MIT + Commons Clause v1.0，Copyright (c) 2025 David Haz |
| 技术栈 | Vue 3.5、Tailwind class、`motion-v`、Hugeicons |
| 关键依赖 | `motion-v@^1.10.2`、`@hugeicons/vue@^1.0.8`、`@hugeicons/core-free-icons@4.3.3` |
| 免费状态 | Vue Bits README 标注为免费组件库；本组件源码在公开注册表中 |

## 状态矩阵

| 能力 | 结果 | 说明 |
| --- | --- | --- |
| success | 可映射 | 通过图标插槽和颜色参数表达，不是原生类型 |
| info | 可映射 | 同上 |
| warning | 可映射 | 同上 |
| error | 可映射 | 同上，但卡片固定 `role="status"` |
| 堆叠 | 部分 | 多个 inline 实例可纵向排列；没有折叠栈、数量徽标或组展开 |
| 关闭 | 有 | `closeButton` 开启后显示关闭按钮 |
| 展开 | 无 | 没有按类型分组的展开结构 |
| 悬停/聚焦暂停 | 有 | 暂停计时 |
| 触屏 | 有 | 下滑关闭，橡皮筋回弹 |
| 减少动态 | 有 | `useReducedMotion`；实测媒体查询为 reduce 时，外层 `transform: none`，只保留 200ms 透明度过渡 |

## 实测

- 单条卡片：356×70.7px，`role="status"`，`aria-live="polite"`，`tabindex="0"`。
- 连点三次 “Show toast” 后得到三个纵向排列的卡片，位置连续、无重叠。
- 键盘聚焦卡片后：`document.activeElement` 正确进入卡片，但 `outline-style: none`，计算后只有阴影，没有可见焦点环。
- 没有原生 success/info/warning/error 语义；错误也不会切换到 `role="alert"`。

证据：`vue-bits-swipe-toast-visible.png`、`vue-bits-swipe-toast-three.png`、`vue-bits-swipe-toast-focus.png`、`vue-bits-swipe-toast-reduced-motion.png`。

## 原样保真注意点

- 优点：Vue 单文件、DOM 紧凑、倒计时熔断线有辨识度、自动暂停、滑动关闭和减少动态都在源码里。
- 不可落地的问题：
  - 项目是 Tailwind 3.4.19，源码使用 `starting:` 变体；实测 Tailwind 3.4.19 不会生成 `starting:` 或 `@starting-style`，进入动画会退化为无起始态。要补齐需要自定义 variant 或升级 Tailwind，属于非配色配置改动。
  - 卡片和按钮都写死 `outline-none`，没有 `focus-visible` 焦点环；实测键盘焦点不可见。
  - 只有 `role="status"`，没有错误 `role="alert"`。
  - 没有按类型分组、数量徽标、组内消息列表和展开按钮。
  - 默认深色背景，需要映射项目浅色品牌 token；位置是底部右侧或 inline，不是顶栏下右上角。

## Vue 3 接入结论

技术上可放进 Vue 3，但不能满足 T008 的完整通知中心要求。它最多可以作为单条 toast 的视觉来源，且当前可访问性与状态矩阵先失败，不能作为完整 Notification Center。

## 许可结论

MIT + Commons Clause 允许作为应用、网站或产品的一部分使用，但不允许单独出售、再许可或把组件本身作为组件库/模板分发。该组合带 Commons Clause，不是标准 OSI 开源许可。接入本项目应保留版权和许可声明；不能把该组件单独打包成可售卖组件或模板。

## 评分

| 维度 | 分数 | 理由 |
| --- | ---: | --- |
| 视觉原创性 25 | 21 | 熔断倒计时线、下滑关闭和紧凑布局有辨识度 |
| 制作精度 25 | 22 | 状态、暂停、滑动、减少动态细节好，但默认深色且焦点环缺失 |
| 交互与动效 20 | 18 | 下滑、回弹、计时暂停完整；无分组展开 |
| 页面契合 15 | 9 | 356px 宽度接近要求，但位置、状态和分组都不匹配 |
| 可用性与可访问性 10 | 6 | 触屏、Esc、减少动态有；焦点不可见，错误无 alert |
| 技术与许可 5 | 4 | Vue/Tailwind 原生，许可可用；但缺 `starting` 变体且有 Commons Clause |
| 总分 | **80** | 数值刚到 system 门槛，但硬门槛失败 |
