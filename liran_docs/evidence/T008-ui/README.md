# T008 设置页与通知 UI 证据

## 真实渲染证据

| 证据 | 内容 | 结论 |
| --- | --- | --- |
| `settings-viewport.png` | 1440×900 设置页顶部 | AI 连接整行，凭据与模型左右分栏，下方执行/运行环境并排；保存栏固定在窗口底部 |
| `settings-viewport-bottom.png` | 设置页滚动到底部 | 长页面可滚动，底部保存栏完整可见 |
| `models-dialog-brands.png` | 获取模型弹窗（品牌分组） | DeepSeek、Kimi、OpenAI 分组，搜索、多选、已选顺序可见 |
| `notification-error.png` | 成功组 + 错误组 | 成功 3 秒摘要，错误常驻，单条可关闭 |
| `notifications-state.png` | 成功组展开 + 错误组 | 分类、数量、逐条关闭和清空错误可见 |
| `settings-narrow.png` | 600×760 窄窗 | 通知宽度 568px，无横向滚动，字段按顺序重排 |

实际证据 JSON：`settings-desktop-evidence.json`、`notifications-desktop-evidence.json`、`settings-narrow-evidence.json`、`settings-siliconflow-evidence.json`。真实渲染字号为 `12/13/16/22px`，可见边框仅 `0.5px`，文本不含中点分隔。

## 质量校验

报告：`quality-report.json`（schema 7 / workflow 1.11 / local / authorized_scope）。

```text
python3 /Users/liran/.config/magpie/library/skills/frontend-website-ui-workflow/scripts/check_ui_quality.py verify liran_docs/evidence/T008-ui/quality-report.json --root . --files src/views/SettingsView.vue src/components/NotificationCenter.vue src/model-family.ts src/notifications.ts src/useNotifications.ts src/styles/app.css src/styles/tokens.css
python3 /Users/liran/.config/magpie/library/skills/frontend-website-ui-workflow/scripts/check_component_fidelity.py liran_docs/evidence/T008-ui/quality-report.json --root .
```

两项均通过。质量脚本只校验证据约束，浏览器真实性、范围完整性和审美判断由本轮真实截图和 Electron 操作承担。

## 组件来源缺口

十来源中没有同时满足“Vue 3 原样接入、成功/信息/警告/错误四类、按类型分组展开、键盘焦点可见、减少动态”的完整通知中心。真实比较了 HeroUI Toast、Arc Toast Stack、Vue Bits Swipe Toast，三者均 80 分以上但分别因 React/Tailwind 4、React/仅底部、缺少分组和焦点可见性被淘汰；Watermelon、Ruixen、Uiverse、Bencho、Arc Notification Center 也有明确排除理由。详细候选、许可、截图和原样哈希见 `liran_docs/evidence/T008-components/README.md`。

因此本轮没有把自绘分组壳冒充来源组件。通知卡的视觉语言参考 Uiverse 单卡 toast，分组、计时、键盘和业务入队由项目外部适配层实现；报告在 `component_change_reason` 中如实记录该缺口。
