// Generates comparison/charts.html — a modern grouped-bar-chart dashboard of
// the @themislib/core vs jotai/zustand/mobx benchmark results.
//
// Design: flat color, colorblind-safe categorical palette, horizontal bars on a
// clearly-labeled log scale (needed because values span ~5 orders of magnitude),
// value labels to the right of each bar, tabular numerals, minimal grid.
import { writeFileSync } from "node:fs";

const LIBS = [
  { key: "themislib", label: "@themislib/core", color: "#2563eb" },
  { key: "jotai", label: "jotai", color: "#059669" },
  { key: "zustand", label: "zustand", color: "#d97706" },
  { key: "mobx", label: "mobx", color: "#7c3aed" },
];

const SECTIONS = [
  {
    title: "Reads",
    unit: "ns/op",
    rows: [
      { op: "counter", themislib: 3.0, jotai: 147, zustand: 6.3, mobx: 18 },
      { op: "derived value", themislib: 4.6, jotai: 117, zustand: 6.2, mobx: 52 },
      { op: "item by id", themislib: 4.7, jotai: 122, zustand: 5.6, mobx: 92 },
      { op: "derived count (1k)", themislib: 1137, jotai: 117, zustand: 1138, mobx: 39403 },
      { op: "async status", themislib: 4.4, jotai: 119, zustand: 4.1, mobx: 17 },
      { op: "derived isValid", themislib: 34, jotai: 120, zustand: 32, mobx: 174 },
      { op: "deep value", themislib: 4.7, jotai: 124, zustand: 5.0, mobx: 160 },
      { op: "batch values", themislib: 7.0, jotai: 125, zustand: 5.0, mobx: 43 },
    ],
  },
  {
    title: "Writes",
    unit: "ns/op",
    rows: [
      { op: "increment", themislib: 350, jotai: 561, zustand: 25, mobx: 90 },
      { op: "set item (1k map)", themislib: 59018, jotai: 59371, zustand: 58345, mobx: 1198 },
      { op: "toggle (1k)", themislib: 4675, jotai: 4876, zustand: 4141, mobx: 245 },
      { op: "set field", themislib: 379, jotai: 573, zustand: 34, mobx: 74 },
      { op: "set deep", themislib: 345, jotai: 436, zustand: 26, mobx: 155 },
      { op: "set all (batch)", themislib: 380, jotai: 413, zustand: 30, mobx: 150 },
    ],
  },
  {
    title: "Notification & async",
    unit: "µs",
    rows: [
      { op: "async load", themislib: 16.2, jotai: 9.5, zustand: 7.7, mobx: 13.3 },
      { op: "notify granularity", themislib: 14894, jotai: 16.8, zustand: 8.5, mobx: 20.1 },
      { op: "notify reaction", themislib: 14898, jotai: 5.2, zustand: 6.4, mobx: 4.6 },
    ],
  },
];

function fmt(v, unit) {
  if (unit === "µs") {
    if (v >= 1000) return (v / 1000).toFixed(1) + "ms";
    return (v >= 100 ? Math.round(v) : v.toFixed(1)) + "µs";
  }
  if (v >= 10000) return (v / 1000).toFixed(0) + "µs";
  if (v >= 1000) return (v / 1000).toFixed(1) + "µs";
  return (v >= 100 ? Math.round(v) : v.toFixed(1)) + "ns";
}

function logWidth(v, min, max) {
  const lv = Math.log10(Math.max(v, 0.1));
  const lmin = Math.log10(Math.max(min, 0.1));
  const lmax = Math.log10(Math.max(max, 0.1));
  if (lmax === lmin) return 50;
  return 2 + ((lv - lmin) / (lmax - lmin)) * 78; // 2%..80%, room for labels
}

const GRID_COLS = "minmax(160px, 1fr) repeat(4, minmax(130px, 1fr))";

let html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>State-management library comparison — @themislib/core vs jotai vs zustand vs mobx</title>
<style>
  :root { --bg:#f8fafc; --card:#fff; --fg:#0f172a; --muted:#64748b; --line:#e2e8f0; --op:#334155; --head-bg:#f1f5f9; color-scheme: light; }
  :root[data-theme="dark"] { --bg:#0b1220; --card:#1e293b; --fg:#e2e8f0; --muted:#94a3b8; --line:#334155; --op:#cbd5e1; --head-bg:#0f172a; color-scheme: dark; }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) { --bg:#0b1220; --card:#1e293b; --fg:#e2e8f0; --muted:#94a3b8; --line:#334155; --op:#cbd5e1; --head-bg:#0f172a; color-scheme: dark; }
  }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--fg);
    font:14px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased; transition: background .2s, color .2s; }
  .header-top { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; }
  .theme-btn { flex:none; padding:6px 12px; border:1px solid var(--line); border-radius:99px;
    background:var(--card); color:var(--fg); font-size:12.5px; font-family:inherit; cursor:pointer; }
  .theme-btn:hover { border-color:var(--muted); }
  .wrap { max-width: 1080px; margin:0 auto; padding: 40px 24px 64px; }
  header h1 { font-size: 22px; letter-spacing:-0.02em; margin:0 0 6px; }
  header .sub { color:var(--muted); font-size:13px; margin:0 0 4px; }
  header .scale-note { color:var(--muted); font-size:12px; }
  .head { display:grid; grid-template-columns:${GRID_COLS}; align-items:center; gap:10px;
    padding:6px 18px; border-bottom:1px solid var(--line); background:var(--head-bg); }
  .head .lib { display:flex; align-items:center; gap:6px; font-size:11px; font-weight:600;
    color:var(--muted); text-transform:uppercase; letter-spacing:0.03em; }
  .head .dot { width:8px; height:8px; border-radius:50%; flex:none; }
  section { background:var(--card); border:1px solid var(--line); border-radius:12px; margin-bottom:24px; overflow:hidden; }
  .sec-head { display:flex; align-items:baseline; gap:10px; padding:14px 18px; border-bottom:1px solid var(--line); }
  .sec-head h2 { font-size:15px; margin:0; letter-spacing:-0.01em; }
  .sec-head .unit { color:var(--muted); font-size:12px; }
  .row { display:grid; grid-template-columns:${GRID_COLS}; align-items:center; gap:10px;
    padding:7px 18px; border-bottom:1px solid var(--line); }
  .row:last-child { border-bottom:none; }
  .op { font-size:12.5px; color:var(--op); }
  .track { display:flex; align-items:center; gap:7px; min-width:0; }
  .bar { height:16px; border-radius:4px; }
  .val { font-size:11px; font-variant-numeric: tabular-nums; font-weight:600; color:var(--op); white-space:nowrap; }
</style>
</head>
<body>
<div class="wrap">
<header>
  <div class="header-top">
    <div>
      <h1>State-management library comparison</h1>
      <p class="sub">@themislib/core vs jotai vs zustand vs mobx — 10 scenarios · Node 27 · Apple Silicon</p>
      <p class="scale-note">Lower is better. Bar length is on a log scale (values span ~5 orders of magnitude); exact values are shown.</p>
    </div>
    <button id="themeToggle" class="theme-btn" type="button">🌙 Dark</button>
  </div>
</header>
`;

for (const section of SECTIONS) {
  const all = section.rows.flatMap((r) => LIBS.map((l) => r[l.key]));
  const min = Math.min(...all);
  const max = Math.max(...all);
  html += `<section><div class="sec-head"><h2>${section.title}</h2><span class="unit">${section.unit}</span></div>`;
  html += `<div class="head"><div></div>${LIBS.map((l) => `<div class="lib"><span class="dot" style="background:${l.color}"></span>${l.label}</div>`).join("")}</div>`;
  for (const row of section.rows) {
    html += `<div class="row"><div class="op">${row.op}</div>`;
    for (const lib of LIBS) {
      const v = row[lib.key];
      const w = logWidth(v, min, max);
      html += `<div class="track"><div class="bar" style="width:${w.toFixed(1)}%;background:${lib.color}"></div><div class="val">${fmt(v, section.unit)}</div></div>`;
    }
    html += `</div>`;
  }
  html += `</section>`;
}

html += `</div>
<script>
  const btn = document.getElementById('themeToggle');
  const root = document.documentElement;
  const isDark = () => {
    const t = root.getAttribute('data-theme');
    if (t) return t === 'dark';
    return matchMedia('(prefers-color-scheme: dark)').matches;
  };
  const apply = (dark) => {
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    btn.textContent = dark ? '☀️ Light' : '🌙 Dark';
  };
  apply(isDark());
  btn.addEventListener('click', () => apply(!isDark()));
</script>
</body></html>`;

writeFileSync(new URL("./charts.html", import.meta.url), html);
console.log("wrote comparison/charts.html", html.length, "bytes");
