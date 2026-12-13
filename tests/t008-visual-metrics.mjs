import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'patchright'

const out = fileURLToPath(new URL('../liran_docs/evidence/T008-ui/', import.meta.url))
const userData = await mkdtemp(join(tmpdir(), 'kaida-t008-metrics-'))
const env = { ...process.env, VITE_DEV_SERVER_URL: '', KAIDA_E2E_USERDATA: userData }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: ['.'], env })
const page = await app.firstWindow()
await page.waitForLoadState('domcontentloaded')
await page.getByText('设置', { exact: true }).first().click()
await page.getByRole('heading', { name: '系统偏好设置' }).waitFor()
await page.waitForTimeout(1200)
const metrics = await page.evaluate(() => {
  const box = (sel) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { top: r.top, left: r.left, width: r.width, height: r.height }
  }
  return {
    innerHeight: window.innerHeight,
    innerWidth: window.innerWidth,
    scrollY: window.scrollY,
    docHeight: document.documentElement.scrollHeight,
    bodyHeight: document.body.getBoundingClientRect().height,
    root: box('body > #app > div'),
    main: box('body > #app > div > main'),
    headerCard: box('body > #app > div > main > div > div'),
    aiCard: box('body > #app > div > main > div > div:nth-of-type(2) > div > section'),
    styles: { html: { height: getComputedStyle(document.documentElement).height, overflow: getComputedStyle(document.documentElement).overflow, scrollHeight: document.documentElement.scrollHeight }, body: { height: getComputedStyle(document.body).height, overflow: getComputedStyle(document.body).overflow, scrollHeight: document.body.scrollHeight, paddingTop: getComputedStyle(document.body).paddingTop }, app: { height: getComputedStyle(document.getElementById('app')).height, overflow: getComputedStyle(document.getElementById('app')).overflow, scrollHeight: document.getElementById('app').scrollHeight } },
    fontSizes: [...new Set([...document.querySelectorAll('main *')].filter(el => { const cs=getComputedStyle(el); const r=el.getBoundingClientRect(); return cs.display!=='none' && r.width>0 && r.height>0 && el.childElementCount===0 && el.textContent?.trim() }).map(el => getComputedStyle(el).fontSize))].sort(),
  }
})
console.log(JSON.stringify(metrics, null, 2))
const fontBreakdown = await page.evaluate(() => { const by = new Map(); for (const el of document.querySelectorAll('main *')) { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); if (cs.display === 'none' || r.width === 0 || r.height === 0) continue; if (el.closest('.material-symbols-outlined')) continue; const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).filter(Boolean).join(' '); if (!text) continue; const size = cs.fontSize; if (!by.has(size)) by.set(size, []); if (by.get(size).length < 5) by.get(size).push(text.slice(0, 32)); } return [...by.entries()].sort((a,b) => parseFloat(a[0])-parseFloat(b[0])); }); console.log('FONT_BREAKDOWN', JSON.stringify(fontBreakdown, null, 2));
await page.screenshot({ path: join(out, 'settings-viewport.png') })
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
await page.waitForTimeout(300)
await page.screenshot({ path: join(out, 'settings-viewport-bottom.png') })
await app.close()
