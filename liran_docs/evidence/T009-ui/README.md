# T009 题库 XLSX 导出导入 UI 证据

## 真实渲染证据

本目录的截图和证据 JSON 由 `tests/t009-ui-evidence.mjs` 在真实 Electron 窗口中采集，使用本地 Supabase 兼容服务端和测试数据（`T009-UI-*`），不包含真实账号、题库或密码。

| 证据 | 内容 | 结论 |
| --- | --- | --- |
| `bank-home-desktop.png` | 1440×900 题库首页三卡片 | 导入、查看、导出并列，层级和间距一致 |
| `bank-export-modal.png` | 1440×900 导出密码弹窗 | 按待执行动作显示标题、说明和按钮；输入框自动聚焦 |
| `bank-home-narrow.png` | 600×760 窄窗首页 | 卡片单列，无横向溢出 |
| `bank-import-desktop.png` | 1440×900 导入页（含文件内重复统计） | 文件区、开始导入、状态条、六项统计和进度条可读 |
| `bank-import-narrow.png` | 600×760 窄窗导入页 | 统计两列排布，无横向溢出 |

真实渲染实测：字号为 `12/14/16/24px`（最多四种、最小 12px），可见边框均为 `0.5px`，主内容文本不含中点分隔，1440×900 和 600×760 下 `scrollWidth <= innerWidth`。全局标题栏保持原样，不在本轮局部改动范围。

## 质量校验

报告：`quality-report.json`（schema 7 / workflow 1.11 / local / authorized_scope）。

```text
python3 /Users/liran/.config/magpie/library/skills/frontend-website-ui-workflow/scripts/check_ui_quality.py verify liran_docs/evidence/T009-ui/quality-report.json --root . --files src/views/BankView.vue src/views/BankImportView.vue src/styles/app.css src/styles/tokens.css src/styles/stitch.css
python3 /Users/liran/.config/magpie/library/skills/frontend-website-ui-workflow/scripts/check_component_fidelity.py liran_docs/evidence/T009-ui/quality-report.json --root .
```

两项均通过。脚本只校验证据约束；真实截图、Electron 操作和范围完整性由本轮执行记录承担。

## 组件范围

本轮为已有题库页的局部功能补充：新增导出入口、复用密码弹窗、补充导入页统计与 XLSX 文案、修正窄窗与可访问性细节。没有替换成十来源外部组件，因此 `components` 与 `motions` 为空，并在报告中记录 `component_change_reason` 与 `motion_change_reason`；所有交互反馈只依赖现有业务样式和 `prefers-reduced-motion` 保护，不冒充来源组件。
