import { COPY, formatMinutesAgo, formatOutageSubnote, formatUpdatedAgo } from './i18n.ts';
import { formatBytes } from './mods.ts';
import { BUCKET_MS } from './store.ts';
import type { AppConfig, Lang, ModArtifacts, PublicStatus, UptimeBucket } from './types.ts';

export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="14" fill="#0E0E10"/><defs><clipPath id="fv-top"><path d="M 0,0 L 264,0 L 264,71.3 Q 132,90.8 0,98.3 Z"/></clipPath><clipPath id="fv-bot"><path d="M 0,105.0 Q 132,99.0 264,81.0 L 264,154 L 0,154 Z"/></clipPath></defs><g transform="translate(7.2, 15.1) scale(0.202)"><g clip-path="url(#fv-top)"><g transform="translate(4.6, -0.45)"><path d="M 52,20 L 68.5,20 L 68.5,126 L 52.5,126 L 52.5,116.5 C 46.5,123.8 38.2,127.5 28.5,127.5 C 12.2,127.5 0,113.2 0,92 C 0,70.8 12.2,56.5 28.5,56.5 C 38.2,56.5 46.5,60.2 52,67.5 Z M 52,92 C 52,79.2 43.8,71.5 32.5,71.5 C 21.8,71.5 16.5,79.8 16.5,92 C 16.5,104.2 21.8,112.5 32.5,112.5 C 43.8,112.5 52,104.8 52,92 Z" transform="translate(22, 0)" fill="#F4F2EE" fill-rule="evenodd"/><path d="M 52,20 L 68.5,20 L 68.5,126 L 52.5,126 L 52.5,116.5 C 46.5,123.8 38.2,127.5 28.5,127.5 C 12.2,127.5 0,113.2 0,92 C 0,70.8 12.2,56.5 28.5,56.5 C 38.2,56.5 46.5,60.2 52,67.5 Z M 52,92 C 52,79.2 43.8,71.5 32.5,71.5 C 21.8,71.5 16.5,79.8 16.5,92 C 16.5,104.2 21.8,112.5 32.5,112.5 C 43.8,112.5 52,104.8 52,92 Z" transform="translate(100, 0)" fill="#F4F2EE" fill-rule="evenodd"/><path d="M 0,58 L 16,58 L 16,69.5 C 20.5,60.8 28.2,56.5 38.5,56.5 C 42.2,56.5 45.2,57.1 47.5,58.0 L 43.2,73.5 C 40.6,72.6 38.2,72.2 35.4,72.2 C 24.8,72.2 16.5,79.4 16.5,93.5 L 16.5,126 L 0,126 Z" transform="translate(180, 0)" fill="#F4F2EE"/></g></g><g clip-path="url(#fv-bot)"><path d="M 52,20 L 68.5,20 L 68.5,126 L 52.5,126 L 52.5,116.5 C 46.5,123.8 38.2,127.5 28.5,127.5 C 12.2,127.5 0,113.2 0,92 C 0,70.8 12.2,56.5 28.5,56.5 C 38.2,56.5 46.5,60.2 52,67.5 Z M 52,92 C 52,79.2 43.8,71.5 32.5,71.5 C 21.8,71.5 16.5,79.8 16.5,92 C 16.5,104.2 21.8,112.5 32.5,112.5 C 43.8,112.5 52,104.8 52,92 Z" transform="translate(22, 0)" fill="#F4F2EE" fill-rule="evenodd"/><path d="M 52,20 L 68.5,20 L 68.5,126 L 52.5,126 L 52.5,116.5 C 46.5,123.8 38.2,127.5 28.5,127.5 C 12.2,127.5 0,113.2 0,92 C 0,70.8 12.2,56.5 28.5,56.5 C 38.2,56.5 46.5,60.2 52,67.5 Z M 52,92 C 52,79.2 43.8,71.5 32.5,71.5 C 21.8,71.5 16.5,79.8 16.5,92 C 16.5,104.2 21.8,112.5 32.5,112.5 C 43.8,112.5 52,104.8 52,92 Z" transform="translate(100, 0)" fill="#F4F2EE" fill-rule="evenodd"/><path d="M 0,58 L 16,58 L 16,69.5 C 20.5,60.8 28.2,56.5 38.5,56.5 C 42.2,56.5 45.2,57.1 47.5,58.0 L 43.2,73.5 C 40.6,72.6 38.2,72.2 35.4,72.2 C 24.8,72.2 16.5,79.4 16.5,93.5 L 16.5,126 L 0,126 Z" transform="translate(180, 0)" fill="#F4F2EE"/></g><path d="M 8.00,103.43 Q 120.00,96.76 232.00,81.45 L 254.00,73.80 L 232.00,85.69 Q 120.00,99.73 8.00,105.13 Z" fill="#C8102E"/></g></svg>`;

const DDR_MARK_BASE = `<defs><g id="ddr-g"><path d="M52 20H68.5V126H52.5V116.5C46.5 123.8 38.2 127.5 28.5 127.5 12.2 127.5 0 113.2 0 92 0 70.8 12.2 56.5 28.5 56.5 38.2 56.5 46.5 60.2 52 67.5ZM52 92C52 79.2 43.8 71.5 32.5 71.5 21.8 71.5 16.5 79.8 16.5 92 16.5 104.2 21.8 112.5 32.5 112.5 43.8 112.5 52 104.8 52 92Z" transform="translate(22 0)" fill="#F4F2EE" fill-rule="evenodd"/><path d="M52 20H68.5V126H52.5V116.5C46.5 123.8 38.2 127.5 28.5 127.5 12.2 127.5 0 113.2 0 92 0 70.8 12.2 56.5 28.5 56.5 38.2 56.5 46.5 60.2 52 67.5ZM52 92C52 79.2 43.8 71.5 32.5 71.5 21.8 71.5 16.5 79.8 16.5 92 16.5 104.2 21.8 112.5 32.5 112.5 43.8 112.5 52 104.8 52 92Z" transform="translate(100 0)" fill="#F4F2EE" fill-rule="evenodd"/><path d="M0 58H16V69.5C20.5 60.8 28.2 56.5 38.5 56.5 42.2 56.5 45.2 57.1 47.5 58L43.2 73.5C40.6 72.6 38.2 72.2 35.4 72.2 24.8 72.2 16.5 79.4 16.5 93.5V126H0Z" transform="translate(180 0)" fill="#F4F2EE"/></g><clipPath id="ddr-t"><path d="M0 0H264V71.3Q132 90.8 0 98.3Z"/></clipPath><clipPath id="ddr-b"><path d="M0 105Q132 99 264 81V154H0Z"/></clipPath></defs><g clip-path="url(#ddr-t)"><use href="#ddr-g" transform="translate(4.4 -0.45)"/></g><g clip-path="url(#ddr-b)"><use href="#ddr-g"/></g><path d="M8 103.43Q120 96.76 232 81.45L254 73.8 232 85.69Q120 99.73 8 105.13Z" fill="#C8102E"/>`;

const GLOBE_SVG = `<svg class="globe-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M2.8 12h18.4"/><path d="M12 2.5a14 14 0 0 1 3.6 9.5 14 14 0 0 1-3.6 9.5 14 14 0 0 1-3.6-9.5A14 14 0 0 1 12 2.5z"/></svg>`;

const DOWNLOAD_SVG = `<svg class="dl-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 20h16"/></svg>`;

const SHARED_CSS = `*,*::before,*::after{box-sizing:border-box}
:root{--ink:#0E0E10;--surf:#151519;--chalk:#F4F2EE;--soft:rgba(244,242,238,.72);--dim:rgba(244,242,238,.46);--line:rgba(244,242,238,.10);--crim:#C8102E;--crim-h:#DC1636;--em:#22C55E;--amb:#F59E0B;--out:#EF4444;--sans:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;--mono:ui-monospace,"Cascadia Mono","SFMono-Regular",Consolas,monospace}
html,body{margin:0;padding:0;min-height:100%;background:var(--ink);color:var(--chalk);font-family:var(--sans);-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
body{position:relative;display:flex;flex-direction:column;min-height:100dvh;isolation:isolate}
body::before{content:"";position:fixed;inset:0;z-index:-2;pointer-events:none;background-image:linear-gradient(to right,rgba(244,242,238,.026) 1px,transparent 1px),linear-gradient(to bottom,rgba(244,242,238,.026) 1px,transparent 1px);background-size:32px 32px;mask-image:radial-gradient(ellipse 85% 75% at 50% 20%,#000 15%,transparent 88%);-webkit-mask-image:radial-gradient(ellipse 85% 75% at 50% 20%,#000 15%,transparent 88%)}
body::after{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(ellipse 60% 48% at 86% -4%,rgba(200,16,46,.12),transparent 72%);transition:background .25s ease}
body[data-state="offline"]::after{background:radial-gradient(ellipse 64% 48% at 84% -4%,rgba(239,68,68,.12),transparent 72%)}
.site-nav{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 24px;border-bottom:1px solid var(--line);background:rgba(14,14,16,.58)}
.brand-lockup{display:inline-flex;align-items:center;gap:11px;text-decoration:none;color:var(--chalk)}
.brand-mark{width:44px;height:20px;display:block;flex:0 0 auto}
.brand-mark--sm{width:34px;height:16px}
.brand-sep{width:1px;height:15px;background:rgba(244,242,238,.22);flex:0 0 auto}
.brand-wordmark{font-size:14px;font-weight:700;letter-spacing:-.025em;color:var(--chalk);line-height:1}
.brand-wordmark span{font-weight:500;color:var(--soft);margin-left:3px}
.nav-link,.nav-back{color:var(--soft);text-decoration:none;border-radius:6px;display:inline-flex;align-items:center;transition:color .15s ease,background-color .15s ease;white-space:nowrap}
.nav-link{font-size:13px;font-weight:500;letter-spacing:-.01em;padding:5px 9px;gap:5px}
.nav-back{font-family:var(--mono);font-size:12px;font-weight:500;padding:4px 8px 4px 4px;gap:8px}
.nav-link:hover,.nav-back:hover{color:var(--chalk);background:rgba(244,242,238,.07)}
.nav-right{display:inline-flex;align-items:center;gap:8px;flex:0 0 auto}
.nav-sep{width:1px;height:16px;background:rgba(244,242,238,.18);margin:0 2px;flex:0 0 auto}
.lang-btn{appearance:none;border:1px solid rgba(244,242,238,.18);background:rgba(14,14,16,.32);color:var(--chalk);font-family:var(--mono);font-size:11.5px;font-weight:500;letter-spacing:.06em;padding:6px 10px;border-radius:999px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;line-height:1;transition:background-color .16s ease,border-color .16s ease}
.lang-btn:hover{background:rgba(244,242,238,.12);border-color:rgba(244,242,238,.36)}
.lang-btn:focus-visible,a:focus-visible,button:focus-visible{outline:2px solid var(--chalk);outline-offset:2px}
.globe-icon{flex:0 0 auto;opacity:.88}
.dot{width:8px;height:8px;border-radius:999px;flex:0 0 auto;display:inline-block}
.dot--sm{width:6px;height:6px}
.dot--live{background:var(--em);animation:pe 2.4s cubic-bezier(.22,1,.36,1) infinite}
.dot--deg{background:var(--amb);animation:pa 2.2s cubic-bezier(.22,1,.36,1) infinite}
.dot--out{background:var(--out);animation:pr 2s cubic-bezier(.22,1,.36,1) infinite}
.dot--ok{background:var(--em)}
.dot--down{background:var(--out)}
@keyframes pe{0%{box-shadow:0 0 0 0 rgba(34,197,94,.5)}70%{box-shadow:0 0 0 6px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
@keyframes pa{0%{box-shadow:0 0 0 0 rgba(245,158,11,.5)}70%{box-shadow:0 0 0 6px rgba(245,158,11,0)}100%{box-shadow:0 0 0 0 rgba(245,158,11,0)}}
@keyframes pr{0%{box-shadow:0 0 0 0 rgba(239,68,68,.55)}70%{box-shadow:0 0 0 6px rgba(239,68,68,0)}100%{box-shadow:0 0 0 0 rgba(239,68,68,0)}}
@media(prefers-reduced-motion:reduce){.dot--live,.dot--deg,.dot--out,.bar--glow{animation:none!important}}
.site-footer{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 24px;border-top:1px solid var(--line);font-family:var(--mono);font-size:11px;color:var(--dim)}
.site-footer a{color:var(--dim);text-decoration:none;transition:color .15s ease}
.site-footer a:hover{color:var(--soft)}
[hidden]{display:none!important}`;

const LANDING_CSS = `${SHARED_CSS}
.landing-main{width:100%;max-width:620px;margin:auto;padding:56px 24px 64px}
.live-pill{display:inline-flex;align-items:center;gap:8px;padding:5px 12px 5px 10px;border-radius:999px;background:rgba(34,197,94,.08);border:1px solid rgba(34,197,94,.24);color:var(--chalk);font-size:12.5px;font-weight:500;text-decoration:none;transition:background-color .16s ease,border-color .16s ease}
.live-pill:hover{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.42)}
.live-pill--deg{background:rgba(245,158,11,.08);border-color:rgba(245,158,11,.28)}
.live-pill--deg:hover{background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.44)}
.live-pill--out{background:rgba(239,68,68,.08);border-color:rgba(239,68,68,.28)}
.live-pill--out:hover{background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.44)}
.pill-sep{color:rgba(244,242,238,.34)}
.pill-count{font-family:var(--mono);font-size:12px;font-variant-numeric:tabular-nums;color:var(--soft)}
.pill-chev{color:var(--dim);font-size:13px;line-height:1;margin-left:1px}
.hero-title{margin:20px 0 0;font-size:clamp(36px,6vw,48px);font-weight:700;letter-spacing:-.04em;line-height:1.04}
.katana-rule{display:block;margin:14px 0 0;width:76px;height:6px}
.meta-pills{display:flex;flex-wrap:wrap;gap:8px;margin-top:24px}
.meta-pill{display:inline-flex;align-items:center;padding:5px 10px;border-radius:6px;background:var(--surf);border:1px solid var(--line);font-family:var(--mono);font-size:11.5px;color:var(--soft);letter-spacing:.01em}
.cta-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:28px}
.btn-primary{border:1px solid rgba(255,255,255,.14);background:var(--crim);color:var(--chalk);font-size:14px;font-weight:600;letter-spacing:-.01em;padding:10px 18px;border-radius:8px;display:inline-flex;align-items:center;gap:8px;text-decoration:none;box-shadow:0 1px 0 rgba(255,255,255,.14) inset,0 6px 20px rgba(200,16,46,.28);transition:background-color .15s ease,transform .15s ease,box-shadow .15s ease}
.btn-primary:hover{background:var(--crim-h);transform:translateY(-1px);box-shadow:0 1px 0 rgba(255,255,255,.16) inset,0 8px 24px rgba(200,16,46,.36)}
.btn-ghost{border:1px solid rgba(244,242,238,.15);background:rgba(244,242,238,.03);color:var(--chalk);font-size:14px;font-weight:500;letter-spacing:-.01em;padding:10px 16px;border-radius:8px;display:inline-flex;align-items:center;gap:6px;text-decoration:none;transition:background-color .15s ease,border-color .15s ease}
.btn-ghost:hover{background:rgba(244,242,238,.08);border-color:rgba(244,242,238,.26)}
@media(max-width:540px){.site-nav{padding:11px 14px;gap:8px}.nav-right{gap:5px}.nav-sep{height:14px;margin:0 1px}.lang-btn{padding:5px 8px;font-size:11px;gap:4px}.landing-main{padding:36px 16px 44px}.hero-title{font-size:34px}.cta-row{margin-top:24px}.btn-primary,.btn-ghost{flex:1 1 auto;justify-content:center;padding:10px 14px;font-size:13.5px}.site-footer{padding:11px 16px;font-size:10.5px}}`;

const STATUS_CSS = `${SHARED_CSS}
.live-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;background:rgba(34,197,94,.07);border:1px solid rgba(34,197,94,.22);font-family:var(--mono);font-size:11px;color:rgba(244,242,238,.82);letter-spacing:.02em;white-space:nowrap}
.live-badge--warn{background:rgba(245,158,11,.08);border-color:rgba(245,158,11,.28)}
.status-main{width:100%;max-width:680px;margin:0 auto;padding:20px 24px 28px;display:flex;flex-direction:column;gap:11px}
.banner{background:var(--surf);border:1px solid rgba(34,197,94,.22);border-radius:10px;padding:13px 16px;display:flex;flex-direction:column;gap:7px}
.banner--deg{border-color:rgba(245,158,11,.34);background:linear-gradient(180deg,rgba(245,158,11,.07) 0%,var(--surf) 100%)}
.banner--out{border-color:rgba(239,68,68,.34);background:linear-gradient(180deg,rgba(239,68,68,.07) 0%,var(--surf) 100%)}
.banner-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.banner-title{display:inline-flex;align-items:center;gap:10px;font-size:16.5px;font-weight:650;letter-spacing:-.02em}
.updated{font-family:var(--mono);font-size:11.5px;font-variant-numeric:tabular-nums;color:var(--dim)}
.banner-sub{margin:0;padding-left:18px;font-size:12.5px;line-height:1.45;color:var(--soft)}
.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.card{background:var(--surf);border:1px solid var(--line);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:5px;min-width:0}
.m-lbl{font-family:var(--mono);font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--dim)}
.m-val{font-size:20px;font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m-val--dim{color:var(--dim)}
.m-den{font-size:13.5px;font-weight:500;color:var(--dim);margin-left:2px}
.m-sub{font-family:var(--mono);font-size:11px;color:var(--dim);line-height:1.2}
.m-sub--out{color:rgba(239,68,68,.85)}
.track{width:100%;height:4px;border-radius:999px;background:rgba(244,242,238,.09);overflow:hidden;margin-top:3px}
.fill{height:4px;border-radius:999px;background:var(--em);transition:width .25s ease}
.probes{background:var(--surf);border:1px solid var(--line);border-radius:10px;overflow:hidden}
.p-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8.5px 15px;border-top:1px solid rgba(244,242,238,.07);font-size:13px}
.p-row:first-child{border-top:0}
.p-name{font-weight:500;letter-spacing:-.01em;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.p-right{display:inline-flex;align-items:center;gap:12px;flex:0 0 auto}
.p-st{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500}
.p-st--ok{color:#4ADE80}
.p-st--down{color:#F87171}
.p-met{font-family:var(--mono);font-size:11.5px;font-variant-numeric:tabular-nums;color:var(--dim);min-width:72px;text-align:right}
.up-card{background:var(--surf);border:1px solid var(--line);border-radius:10px;padding:12px 15px}
.up-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.up-pct{font-family:var(--mono);font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;color:#4ADE80}
.up-pct--warn{color:#F87171}
.up-pct--dim{color:var(--dim)}
.bars{display:grid;grid-template-columns:repeat(48,minmax(0,1fr));gap:3px;height:26px;margin:9px 0 8px;align-items:stretch}
.bar{border:0;padding:0;border-radius:2px;background:rgba(34,197,94,.78);cursor:pointer;transition:transform .12s ease,background-color .12s ease}
.bar:hover,.bar:focus-visible{background:#4ADE80;transform:scaleY(1.12);outline:none}
.bar--deg{background:rgba(245,158,11,.85)}
.bar--deg:hover,.bar--deg:focus-visible{background:#FBBF24}
.bar--down{background:var(--out)}
.bar--down:hover,.bar--down:focus-visible{background:#F87171}
.bar--unk{background:rgba(244,242,238,.11)}
.bar--unk:hover,.bar--unk:focus-visible{background:rgba(244,242,238,.26)}
.bar--glow{background:var(--out);box-shadow:0 0 8px rgba(239,68,68,.8);animation:bg 1.9s ease-in-out infinite}
@keyframes bg{0%,100%{box-shadow:0 0 4px rgba(239,68,68,.55);opacity:.92}50%{box-shadow:0 0 11px rgba(239,68,68,.95);opacity:1}}
.up-axis{display:flex;align-items:center;justify-content:space-between;gap:8px;font-family:var(--mono);font-size:10.5px;color:var(--dim)}
.up-axis>span:first-child,.up-axis>span:last-child{flex:0 0 auto;white-space:nowrap}
.up-read{text-align:center;color:var(--soft);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.up-read--down{color:#F87171}
@media(max-width:540px){.site-nav{padding:11px 14px;gap:8px}.nav-right{gap:5px}.nav-sep{height:14px;margin:0 1px}.lang-btn{padding:5px 8px;font-size:11px;gap:4px}.live-badge{padding:4px 7px;font-size:10.5px;gap:5px}.nav-back{font-size:11.5px;gap:6px;padding:4px 6px 4px 2px}.status-main{padding:14px 14px 18px;gap:10px}.banner{padding:12px 13px}.banner-title{font-size:15px}.metrics{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.card--wide{grid-column:1/-1}.card{padding:11px 12px}.m-val{font-size:18px}.p-row{padding:8.5px 12px;font-size:12.5px}.p-right{gap:8px}.p-met{min-width:64px;font-size:11px}.up-card{padding:11px 12px}.bars{gap:2px;height:24px}.site-footer{padding:11px 16px;font-size:10.5px}}`;

const MODS_CSS = `${SHARED_CSS}
.mods-main{width:100%;max-width:680px;margin:auto;padding:38px 24px 48px;display:flex;flex-direction:column;gap:22px}
.mods-head{display:flex;flex-direction:column;align-items:flex-start}
.mods-head-top{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;flex-wrap:wrap}
.mods-title-group{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.mods-title{margin:0;font-size:clamp(32px,5vw,42px);font-weight:700;letter-spacing:-.04em;line-height:1.05}
.mods-sub{font-family:var(--mono);font-size:12px;color:var(--dim);letter-spacing:.01em}
.ver-chip{display:inline-flex;align-items:center;padding:5px 10px;border-radius:6px;background:var(--surf);border:1px solid var(--line);font-family:var(--mono);font-size:11.5px;color:var(--soft);letter-spacing:.01em;white-space:nowrap}
.katana-rule{display:block;margin:12px 0 0;width:76px;height:6px}
.mods-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.mod-card{background:var(--surf);border:1px solid var(--line);border-radius:10px;padding:18px;display:flex;flex-direction:column;justify-content:space-between;gap:18px;min-width:0}
.mod-card--rec{border-color:rgba(200,16,46,.34);background:linear-gradient(180deg,rgba(200,16,46,.07) 0%,var(--surf) 72%)}
.mod-top{display:flex;flex-direction:column;gap:8px}
.mod-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.mod-name{margin:0;font-size:15.5px;font-weight:650;letter-spacing:-.02em;color:var(--chalk)}
.mod-tag{font-family:var(--mono);font-size:10.5px;font-weight:500;letter-spacing:.03em;padding:3px 8px;border-radius:999px;border:1px solid var(--line);color:var(--soft);background:rgba(244,242,238,.04);white-space:nowrap}
.mod-tag--rec{border-color:rgba(200,16,46,.42);background:rgba(200,16,46,.16);color:var(--chalk)}
.mod-note{margin:0;font-size:13px;line-height:1.45;color:var(--soft);min-height:38px}
.mod-foot{display:flex;flex-direction:column;gap:8px}
.dl-icon{flex:0 0 auto}
.btn-primary,.btn-ghost{font-family:var(--sans);font-size:13.5px;letter-spacing:-.01em;padding:10px 14px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;gap:7px;width:100%;text-decoration:none;line-height:1.2}
.btn-primary{border:1px solid rgba(255,255,255,.14);background:var(--crim);color:var(--chalk);font-weight:600;box-shadow:0 1px 0 rgba(255,255,255,.14) inset,0 6px 20px rgba(200,16,46,.28);transition:background-color .15s ease,transform .15s ease,box-shadow .15s ease}
.btn-primary:hover{background:var(--crim-h);transform:translateY(-1px);box-shadow:0 1px 0 rgba(255,255,255,.16) inset,0 8px 24px rgba(200,16,46,.36)}
.btn-ghost{border:1px solid rgba(244,242,238,.16);background:rgba(244,242,238,.04);color:var(--chalk);font-weight:500;transition:background-color .15s ease,border-color .15s ease}
.btn-ghost:hover{background:rgba(244,242,238,.09);border-color:rgba(244,242,238,.28)}
.btn-off{opacity:.48;cursor:not-allowed;box-shadow:none;transform:none;pointer-events:none}
.mod-meta{font-family:var(--mono);font-size:11px;color:var(--dim);display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.mod-file{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.mod-size{flex:0 0 auto;white-space:nowrap;font-variant-numeric:tabular-nums}
.mods-strip{padding:11px 14px;border-radius:8px;background:rgba(21,21,25,.72);border:1px solid var(--line);font-family:var(--mono);font-size:11px;line-height:1.5;color:var(--dim);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.mods-links{display:inline-flex;align-items:center;gap:12px;flex:0 0 auto}
.mods-links a{color:var(--soft);text-decoration:none;transition:color .15s ease}
.mods-links a:hover{color:var(--chalk)}
@media(max-width:600px){.site-nav{padding:11px 14px;gap:8px}.nav-back{font-size:11.5px;gap:6px;padding:4px 6px 4px 2px}.lang-btn{padding:5px 8px;font-size:11px;gap:4px}.mods-main{padding:24px 16px 32px;gap:16px}.mods-grid{grid-template-columns:1fr}.mod-card{padding:16px;gap:14px}.mod-note{min-height:0}.site-footer{padding:11px 16px;font-size:10.5px}}`;

export function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function formatUtcRange(startMs: number): string {
  const s = new Date(startMs);
  const e = new Date(startMs + BUCKET_MS);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(s.getUTCHours())}:${p(s.getUTCMinutes())}–${p(e.getUTCHours())}:${p(e.getUTCMinutes())} UTC`;
}

function formatBucketLabel(bucket: UptimeBucket, lang: Lang): string {
  const d = COPY[lang];
  const range = formatUtcRange(bucket.startMs);
  if (bucket.state === 'unknown') return `${range} · ${d.barNoData}`;
  if (bucket.state === 'up') return `${range} · ${d.barOperational}`;
  if (bucket.state === 'degraded') {
    return bucket.downMinutes > 0
      ? `${range} · ${d.barDegraded} (${bucket.downMinutes}m)`
      : `${range} · ${d.barDegraded}`;
  }
  return `${range} · ${d.barOutage} (${bucket.downMinutes}m)`;
}

function formatDefaultReadout(status: PublicStatus, nowMs: number, lang: Lang): string {
  const d = COPY[lang];
  if (!status.online) {
    return formatMinutesAgo(status.lastSeenAt, nowMs, lang);
  }
  if (status.uptime24h.pct === null) {
    return d.noDataYet;
  }
  if (status.uptime24h.outageCount === 0) {
    return d.noOutages24h;
  }
  if (status.uptime24h.outageCount === 1) {
    return d.outageSingular;
  }
  return `${status.uptime24h.outageCount} ${d.outagePlural}`;
}

function playerPillText(status: PublicStatus, lang: Lang): string {
  const d = COPY[lang];
  if (!status.online) return d.serverUnreachable;
  if (status.players.max > 0) {
    return `${status.players.online} / ${status.players.max} ${d.playersUnit}`;
  }
  return `${status.players.online} ${d.playersUnit}`;
}

export function renderLandingHtml(status: PublicStatus, config: AppConfig, lang: Lang): string {
  const d = COPY[lang];
  const pillClass =
    status.state === 'online'
      ? 'live-pill'
      : status.state === 'degraded'
        ? 'live-pill live-pill--deg'
        : 'live-pill live-pill--out';
  const dotClass =
    status.state === 'online'
      ? 'dot dot--live'
      : status.state === 'degraded'
        ? 'dot dot--deg'
        : 'dot dot--out';
  const stateLabel =
    status.state === 'online' ? d.online : status.state === 'degraded' ? d.degraded : d.offline;

  const initPayload = safeJsonForScript({
    lang,
    state: status.state,
    online: status.online,
    playersOnline: status.players.online,
    playersMax: status.players.max,
  });

  const clientDict = safeJsonForScript({
    en: {
      t: COPY.en.landingTitle,
      ll: COPY.en.langLabel,
      ns: COPY.en.navStatus,
      on: COPY.en.online,
      dg: COPY.en.degraded,
      of: COPY.en.offline,
      pu: COPY.en.playersUnit,
      su: COPY.en.serverUnreachable,
      wl: COPY.en.whitelistOnly,
      jd: COPY.en.joinDiscord,
      ss: COPY.en.serverStatus,
    },
    es: {
      t: COPY.es.landingTitle,
      ll: COPY.es.langLabel,
      ns: COPY.es.navStatus,
      on: COPY.es.online,
      dg: COPY.es.degraded,
      of: COPY.es.offline,
      pu: COPY.es.playersUnit,
      su: COPY.es.serverUnreachable,
      wl: COPY.es.whitelistOnly,
      jd: COPY.es.joinDiscord,
      ss: COPY.es.serverStatus,
    },
  });

  const discordHref = escapeHtml(config.discordUrl);
  const discordLabel = escapeHtml(displayUrl(config.discordUrl));

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(d.landingTitle)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<noscript><meta http-equiv="refresh" content="30"></noscript>
<style>${LANDING_CSS}</style>
</head>
<body data-state="${status.state}">
<header class="site-nav">
  <a class="brand-lockup" href="/" aria-label="${escapeHtml(status.serverName)}">
    <svg class="brand-mark" viewBox="6 18 250 112" fill="none" aria-hidden="true">${DDR_MARK_BASE}</svg>
    <span class="brand-sep" aria-hidden="true"></span>
    <span class="brand-wordmark">dahdor<span>smp</span></span>
  </a>
  <div class="nav-right">
    <a class="nav-link" href="/status"><span data-i="ns">${escapeHtml(d.navStatus)}</span> <span aria-hidden="true">&rarr;</span></a>
    <span class="nav-sep" aria-hidden="true"></span>
    <button type="button" class="lang-btn" id="lang-btn" aria-label="${escapeHtml(d.langLabel)}">${GLOBE_SVG}<span id="lang-code">${lang.toUpperCase()}</span></button>
  </div>
</header>
<main class="landing-main">
  <a class="${pillClass}" href="/status">
    <span class="${dotClass}" aria-hidden="true"></span>
    <span id="pill-state">${escapeHtml(stateLabel)}</span>
    <span class="pill-sep" aria-hidden="true">&middot;</span>
    <span class="pill-count" id="pill-count">${escapeHtml(playerPillText(status, lang))}</span>
    <span class="pill-chev" aria-hidden="true">&rsaquo;</span>
  </a>
  <h1 class="hero-title">${escapeHtml(status.serverName)}</h1>
  <svg class="katana-rule" viewBox="0 0 76 6" fill="none" aria-hidden="true"><path d="M0 4.8Q36 3.5 68 1.2L76 .2 68 2.6Q36 4.6 0 5.4Z" fill="#C8102E"/></svg>
  <div class="meta-pills">
    <span class="meta-pill">${escapeHtml(status.edition)}</span>
    <span class="meta-pill">Bedrock Crossplay</span>
    <span class="meta-pill" data-i="wl">${escapeHtml(d.whitelistOnly)}</span>
  </div>
  <div class="cta-row">
    <a class="btn-primary" href="${discordHref}" rel="noopener noreferrer"><span data-i="jd">${escapeHtml(d.joinDiscord)}</span> <span aria-hidden="true">&rarr;</span></a>
    <a class="btn-ghost" href="/status" data-i="ss">${escapeHtml(d.serverStatus)}</a>
  </div>
</main>
<footer class="site-footer">
  <span>mc.dahdor.gg</span>
  <a href="${discordHref}" rel="noopener noreferrer">${discordLabel}</a>
</footer>
<script>(()=>{const S=${initPayload},D=${clientDict},K='dahdor-lang';let L=S.lang;const q=new URLSearchParams(location.search).get('lang');if(!q){try{const v=localStorage.getItem(K);if(v==='en'||v==='es')L=v}catch{}}const $=id=>document.getElementById(id);function A(l){L=l;const c=D[l];document.documentElement.lang=l;document.title=c.t;document.querySelectorAll('[data-i]').forEach(e=>{const k=e.dataset.i;if(k&&c[k])e.textContent=c[k]});$('lang-code').textContent=l.toUpperCase();$('lang-btn').setAttribute('aria-label',c.ll);$('pill-state').textContent=S.state==='online'?c.on:S.state==='degraded'?c.dg:c.of;$('pill-count').textContent=!S.online?c.su:S.playersMax>0?S.playersOnline+' / '+S.playersMax+' '+c.pu:S.playersOnline+' '+c.pu}if(L!==S.lang)A(L);$('lang-btn').addEventListener('click',e=>{const n=L==='en'?'es':'en';try{localStorage.setItem(K,n)}catch{}A(n);if(e.detail>0)e.currentTarget.blur()})})();</script>
</body>
</html>`;
}

export function renderStatusHtml(
  status: PublicStatus,
  _config: AppConfig,
  lang: Lang,
  nowMs: number = Date.now(),
): string {
  const d = COPY[lang];
  const bannerClass =
    status.state === 'online'
      ? 'banner'
      : status.state === 'degraded'
        ? 'banner banner--deg'
        : 'banner banner--out';
  const bannerDot =
    status.state === 'online'
      ? 'dot dot--live'
      : status.state === 'degraded'
        ? 'dot dot--deg'
        : 'dot dot--out';
  const bannerTitle =
    status.state === 'online'
      ? d.allOperational
      : status.state === 'degraded'
        ? d.partialOutage
        : d.serverUnreachable;

  const pctFill =
    status.online && status.players.max > 0
      ? Math.min(100, Math.max(0, (status.players.online / status.players.max) * 100))
      : 0;

  const latencyVal =
    status.online && status.latencyMs !== null ? `${status.latencyMs} ms` : '&mdash;';
  const latencySub = status.online && status.latencyMs !== null ? d.relayRoute : d.unreachableLower;

  const javaMetric =
    status.probes.java.ok && status.probes.java.latencyMs !== null
      ? `${status.probes.java.latencyMs} ms`
      : d.timeoutLower;
  const bedrockMetric =
    status.probes.bedrock.ok && status.probes.bedrock.latencyMs !== null
      ? `${status.probes.bedrock.latencyMs} ms`
      : d.timeoutLower;
  const tunnelMetric = status.probes.tunnel.ok
    ? `${status.probes.tunnel.lossPct ?? 0}${d.lossSuffix}`
    : d.downLower;

  const uptimePctText =
    status.uptime24h.pct !== null
      ? `${status.uptime24h.pct.toFixed(1)}${d.uptimeSuffix}`
      : '&mdash;';
  const uptimePctClass =
    status.uptime24h.pct === null
      ? 'up-pct up-pct--dim'
      : status.uptime24h.pct < 99.5 || !status.online
        ? 'up-pct up-pct--warn'
        : 'up-pct';

  const barsHtml = status.uptime24h.buckets
    .map((bucket, idx) => {
      const label = escapeHtml(formatBucketLabel(bucket, lang));
      let cls = 'bar';
      if (bucket.state === 'degraded') cls += ' bar--deg';
      else if (bucket.state === 'down') {
        cls +=
          idx === status.uptime24h.buckets.length - 1 && !status.online
            ? ' bar--down bar--glow'
            : ' bar--down';
      } else if (bucket.state === 'unknown') cls += ' bar--unk';
      return `<button type="button" class="${cls}" data-b="${idx}" role="listitem" title="${label}"></button>`;
    })
    .join('');

  const defaultReadout = formatDefaultReadout(status, nowMs, lang);
  const initPayload = safeJsonForScript({ lang, status });

  const clientDict = safeJsonForScript({
    en: {
      t: COPY.en.statusTitle,
      ll: COPY.en.langLabel,
      lv: COPY.en.live,
      rc: COPY.en.reconnecting,
      ao: COPY.en.allOperational,
      po: COPY.en.partialOutage,
      su: COPY.en.serverUnreachable,
      ro: COPY.en.relayOnlineSuffix,
      nr: COPY.en.noRecentContact,
      ls: COPY.en.lastSeenPrefix,
      ag: COPY.en.agoSuffix,
      up: COPY.en.updatedPrefix,
      pl: COPY.en.players,
      rl: COPY.en.relayLatency,
      rr: COPY.en.relayRoute,
      ed: COPY.en.edition,
      rh: COPY.en.relayHost,
      js: COPY.en.javaServer,
      rt: COPY.en.relayTunnel,
      op: COPY.en.operational,
      un: COPY.en.unreachable,
      ul: COPY.en.unreachableLower,
      ol: COPY.en.onlineLower,
      dl: COPY.en.downLower,
      tl: COPY.en.timeoutLower,
      lx: COPY.en.lossSuffix,
      u2: COPY.en.uptime24h,
      ux: COPY.en.uptimeSuffix,
      a2: COPY.en.ago24h,
      nw: COPY.en.now,
      no: COPY.en.noOutages24h,
      nd: COPY.en.noDataYet,
      os: COPY.en.outageSingular,
      oq: COPY.en.outagePlural,
      em: COPY.en.externalRelayMonitor,
      bo: COPY.en.barOperational,
      bd: COPY.en.barDegraded,
      bx: COPY.en.barOutage,
      bn: COPY.en.barNoData,
    },
    es: {
      t: COPY.es.statusTitle,
      ll: COPY.es.langLabel,
      lv: COPY.es.live,
      rc: COPY.es.reconnecting,
      ao: COPY.es.allOperational,
      po: COPY.es.partialOutage,
      su: COPY.es.serverUnreachable,
      ro: COPY.es.relayOnlineSuffix,
      nr: COPY.es.noRecentContact,
      ls: COPY.es.lastSeenPrefix,
      ag: COPY.es.agoSuffix,
      up: COPY.es.updatedPrefix,
      pl: COPY.es.players,
      rl: COPY.es.relayLatency,
      rr: COPY.es.relayRoute,
      ed: COPY.es.edition,
      rh: COPY.es.relayHost,
      js: COPY.es.javaServer,
      rt: COPY.es.relayTunnel,
      op: COPY.es.operational,
      un: COPY.es.unreachable,
      ul: COPY.es.unreachableLower,
      ol: COPY.es.onlineLower,
      dl: COPY.es.downLower,
      tl: COPY.es.timeoutLower,
      lx: COPY.es.lossSuffix,
      u2: COPY.es.uptime24h,
      ux: COPY.es.uptimeSuffix,
      a2: COPY.es.ago24h,
      nw: COPY.es.now,
      no: COPY.es.noOutages24h,
      nd: COPY.es.noDataYet,
      os: COPY.es.outageSingular,
      oq: COPY.es.outagePlural,
      em: COPY.es.externalRelayMonitor,
      bo: COPY.es.barOperational,
      bd: COPY.es.barDegraded,
      bx: COPY.es.barOutage,
      bn: COPY.es.barNoData,
    },
  });

  const clientScript = `(()=>{const B=${initPayload},D=${clientDict},K='dahdor-lang',BM=${BUCKET_MS};let L=B.lang,S=B.status,H=-1,C=1;const q=new URLSearchParams(location.search).get('lang');if(!q){try{const v=localStorage.getItem(K);if(v==='en'||v==='es')L=v}catch{}}const $=id=>document.getElementById(id);const p2=n=>String(n).padStart(2,'0');function rng(ms){const a=new Date(ms),b=new Date(ms+BM);return p2(a.getHours())+':'+p2(a.getMinutes())+'–'+p2(b.getHours())+':'+p2(b.getMinutes())}function seen(ts){const c=D[L];if(ts==null)return c.nr;const m=Math.floor(Math.max(0,Date.now()-ts)/6e4);const s=m<1?'<1 min':m<60?m+' min':Math.floor(m/60)+'h'+(m%60?' '+m%60+'m':'');return L==='es'?c.ls+' '+s:c.ls+' '+s+' '+c.ag}function upd(ts){const c=D[L];const sec=Math.max(0,Math.floor((Date.now()-ts)/1e3));const s=sec<60?sec+'s':sec<3600?Math.floor(sec/60)+'m':Math.floor(sec/3600)+'h';return L==='es'?c.up+' '+s:c.up+' '+s+' '+c.ag}function blbl(b){const c=D[L],r=rng(b.startMs);if(b.state==='unknown')return r+' · '+c.bn;if(b.state==='up')return r+' · '+c.bo;if(b.state==='degraded')return r+' · '+c.bd+(b.downMinutes>0?' ('+b.downMinutes+'m)':'');return r+' · '+c.bx+' ('+b.downMinutes+'m)'}function defRead(){const c=D[L];if(!S.online)return seen(S.lastSeenAt);if(S.uptime24h.pct==null)return c.nd;if(S.uptime24h.outageCount===0)return c.no;if(S.uptime24h.outageCount===1)return c.os;return S.uptime24h.outageCount+' '+c.oq}function setProbe(id,ok,met){const c=D[L];$(id+'-st').className='p-st '+(ok?'p-st--ok':'p-st--down');$(id+'-dot').className='dot dot--sm '+(ok?'dot--ok':'dot--down');$(id+'-txt').textContent=ok?c.op:c.un;$(id+'-met').textContent=met}function render(){const c=D[L];document.documentElement.lang=L;document.title=c.t;document.body.dataset.state=S.state;document.querySelectorAll('[data-i]').forEach(e=>{const k=e.dataset.i;if(k&&c[k])e.textContent=c[k]});$('lang-code').textContent=L.toUpperCase();$('lang-btn').setAttribute('aria-label',c.ll);$('live-badge').className='live-badge'+(C?'':' live-badge--warn');$('live-dot').className='dot dot--sm '+(C?'dot--live':'dot--deg');$('live-txt').textContent=C?c.lv:c.rc;$('banner').className=S.state==='online'?'banner':S.state==='degraded'?'banner banner--deg':'banner banner--out';$('b-dot').className='dot '+(S.state==='online'?'dot--live':S.state==='degraded'?'dot--deg':'dot--out');$('b-title').textContent=S.state==='online'?c.ao:S.state==='degraded'?c.po:c.su;$('updated').textContent=upd(S.updatedAt);const sub=$('b-sub');if(!S.online){sub.hidden=false;sub.textContent=seen(S.lastSeenAt)+' · '+c.ro}else{sub.hidden=true}$('pl-val').className='m-val'+(S.online?'':' m-val--dim');$('pl-on').textContent=String(S.online?S.players.online:0);$('pl-den').textContent=S.players.max>0?'/ '+S.players.max:'';const pct=S.online&&S.players.max>0?Math.min(100,Math.max(0,(S.players.online/S.players.max)*100)):0;$('pl-fill').style.width=pct.toFixed(1)+'%';$('pl-track').setAttribute('aria-valuenow',String(S.online?S.players.online:0));$('pl-track').setAttribute('aria-valuemax',String(S.players.max));const hasLat=S.online&&S.latencyMs!=null;$('lat-val').className='m-val'+(hasLat?'':' m-val--dim');$('lat-val').textContent=hasLat?S.latencyMs+' ms':'—';$('lat-sub').className='m-sub'+(hasLat?'':' m-sub--out');$('lat-sub').textContent=hasLat?c.rr:c.ul;$('ed-val').textContent=S.edition;$('p-relay-row').hidden=S.state==='online';setProbe('p-relay',true,c.ol);setProbe('p-java',S.probes.java.ok,S.probes.java.ok&&S.probes.java.latencyMs!=null?S.probes.java.latencyMs+' ms':c.tl);setProbe('p-bed',S.probes.bedrock.ok,S.probes.bedrock.ok&&S.probes.bedrock.latencyMs!=null?S.probes.bedrock.latencyMs+' ms':c.tl);setProbe('p-tun',S.probes.tunnel.ok,S.probes.tunnel.ok?(S.probes.tunnel.lossPct??0)+c.lx:c.dl);const up=$('up-pct');if(S.uptime24h.pct==null){up.className='up-pct up-pct--dim';up.textContent='—'}else{up.className='up-pct'+(S.uptime24h.pct<99.5||!S.online?' up-pct--warn':'');up.textContent=S.uptime24h.pct.toFixed(1)+c.ux}const bs=$('bars').children;const arr=S.uptime24h.buckets;for(let i=0;i<bs.length&&i<arr.length;i++){const b=arr[i],el=bs[i],lbl=blbl(b);let cl='bar';if(b.state==='degraded')cl+=' bar--deg';else if(b.state==='down')cl+=i===arr.length-1&&!S.online?' bar--down bar--glow':' bar--down';else if(b.state==='unknown')cl+=' bar--unk';el.className=cl;el.title=lbl}const rd=$('up-read');if(H>=0&&arr[H]){rd.textContent=blbl(arr[H]);rd.className='up-read'+(arr[H].state==='down'?' up-read--down':'')}else{rd.textContent=defRead();rd.className='up-read'+(!S.online?' up-read--down':'')}}const bars=$('bars');bars.addEventListener('mouseover',e=>{const t=e.target.closest('.bar');if(!t)return;H=Number(t.dataset.b);render()});bars.addEventListener('focusin',e=>{const t=e.target.closest('.bar');if(!t)return;H=Number(t.dataset.b);render()});bars.addEventListener('mouseleave',()=>{H=-1;render()});bars.addEventListener('focusout',()=>{H=-1;render()});$('lang-btn').addEventListener('click',e=>{const n=L==='en'?'es':'en';try{localStorage.setItem(K,n)}catch{}L=n;render();if(e.detail>0)e.currentTarget.blur()});render();setInterval(()=>{$('updated').textContent=upd(S.updatedAt);if(!S.online){$('b-sub').textContent=seen(S.lastSeenAt)+' · '+D[L].ro;if(H<0)$('up-read').textContent=defRead()}},1000);if(typeof EventSource!=='undefined'){const es=new EventSource('/status/events');es.addEventListener('open',()=>{C=1;render()});es.addEventListener('error',()=>{C=0;render()});es.addEventListener('status',e=>{try{S=JSON.parse(e.data);C=1;render()}catch{}})}})();`;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(d.statusTitle)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<noscript><meta http-equiv="refresh" content="30"></noscript>
<style>${STATUS_CSS}</style>
</head>
<body data-state="${status.state}">
<header class="site-nav">
  <a class="nav-back" href="/"><span aria-hidden="true">&larr;</span><svg class="brand-mark brand-mark--sm" viewBox="6 18 250 112" fill="none" aria-hidden="true">${DDR_MARK_BASE}</svg><span>mc.dahdor.gg</span></a>
  <div class="nav-right">
    <span class="live-badge" id="live-badge"><span class="dot dot--sm dot--live" id="live-dot" aria-hidden="true"></span><span id="live-txt">${escapeHtml(d.live)}</span></span>
    <span class="nav-sep" aria-hidden="true"></span>
    <button type="button" class="lang-btn" id="lang-btn" aria-label="${escapeHtml(d.langLabel)}">${GLOBE_SVG}<span id="lang-code">${lang.toUpperCase()}</span></button>
  </div>
</header>
<main class="status-main">
  <div class="${bannerClass}" id="banner">
    <div class="banner-top">
      <div class="banner-title"><span class="${bannerDot}" id="b-dot" aria-hidden="true"></span><span id="b-title">${escapeHtml(bannerTitle)}</span></div>
      <span class="updated" id="updated">${escapeHtml(formatUpdatedAgo(status.updatedAt, nowMs, lang))}</span>
    </div>
    <p class="banner-sub" id="b-sub"${status.online ? ' hidden' : ''}>${escapeHtml(formatOutageSubnote(status.lastSeenAt, nowMs, lang))}</p>
  </div>
  <div class="metrics">
    <div class="card card--wide">
      <span class="m-lbl" data-i="pl">${escapeHtml(d.players)}</span>
      <div class="m-val${status.online ? '' : ' m-val--dim'}" id="pl-val"><span id="pl-on">${status.online ? status.players.online : 0}</span><span class="m-den" id="pl-den">${status.players.max > 0 ? `/ ${status.players.max}` : ''}</span></div>
      <div class="track" id="pl-track" role="progressbar" aria-valuenow="${status.online ? status.players.online : 0}" aria-valuemin="0" aria-valuemax="${status.players.max}" aria-label="${escapeHtml(d.players)}"><div class="fill" id="pl-fill" style="width:${pctFill.toFixed(1)}%"></div></div>
    </div>
    <div class="card">
      <span class="m-lbl" data-i="rl">${escapeHtml(d.relayLatency)}</span>
      <div class="m-val${status.online && status.latencyMs !== null ? '' : ' m-val--dim'}" id="lat-val">${latencyVal}</div>
      <span class="m-sub${status.online && status.latencyMs !== null ? '' : ' m-sub--out'}" id="lat-sub">${escapeHtml(latencySub)}</span>
    </div>
    <div class="card">
      <span class="m-lbl" data-i="ed">${escapeHtml(d.edition)}</span>
      <div class="m-val" id="ed-val">${escapeHtml(status.edition)}</div>
      <span class="m-sub">+ Bedrock</span>
    </div>
  </div>
  <div class="probes" aria-label="Service probes">
    <div class="p-row" id="p-relay-row"${status.state === 'online' ? ' hidden' : ''}>
      <span class="p-name" data-i="rh">${escapeHtml(d.relayHost)}</span>
      <span class="p-right">
        <span class="p-st p-st--ok" id="p-relay-st"><span class="dot dot--sm dot--ok" id="p-relay-dot" aria-hidden="true"></span><span id="p-relay-txt">${escapeHtml(d.operational)}</span></span>
        <span class="p-met" id="p-relay-met">${escapeHtml(d.onlineLower)}</span>
      </span>
    </div>
    <div class="p-row">
      <span class="p-name" data-i="js">${escapeHtml(d.javaServer)}</span>
      <span class="p-right">
        <span class="p-st ${status.probes.java.ok ? 'p-st--ok' : 'p-st--down'}" id="p-java-st"><span class="dot dot--sm ${status.probes.java.ok ? 'dot--ok' : 'dot--down'}" id="p-java-dot" aria-hidden="true"></span><span id="p-java-txt">${escapeHtml(status.probes.java.ok ? d.operational : d.unreachable)}</span></span>
        <span class="p-met" id="p-java-met">${escapeHtml(javaMetric)}</span>
      </span>
    </div>
    <div class="p-row">
      <span class="p-name">${escapeHtml(d.bedrockCrossplay)}</span>
      <span class="p-right">
        <span class="p-st ${status.probes.bedrock.ok ? 'p-st--ok' : 'p-st--down'}" id="p-bed-st"><span class="dot dot--sm ${status.probes.bedrock.ok ? 'dot--ok' : 'dot--down'}" id="p-bed-dot" aria-hidden="true"></span><span id="p-bed-txt">${escapeHtml(status.probes.bedrock.ok ? d.operational : d.unreachable)}</span></span>
        <span class="p-met" id="p-bed-met">${escapeHtml(bedrockMetric)}</span>
      </span>
    </div>
    <div class="p-row">
      <span class="p-name" data-i="rt">${escapeHtml(d.relayTunnel)}</span>
      <span class="p-right">
        <span class="p-st ${status.probes.tunnel.ok ? 'p-st--ok' : 'p-st--down'}" id="p-tun-st"><span class="dot dot--sm ${status.probes.tunnel.ok ? 'dot--ok' : 'dot--down'}" id="p-tun-dot" aria-hidden="true"></span><span id="p-tun-txt">${escapeHtml(status.probes.tunnel.ok ? d.operational : d.unreachable)}</span></span>
        <span class="p-met" id="p-tun-met">${escapeHtml(tunnelMetric)}</span>
      </span>
    </div>
  </div>
  <div class="up-card">
    <div class="up-head">
      <span class="m-lbl" data-i="u2">${escapeHtml(d.uptime24h)}</span>
      <span class="${uptimePctClass}" id="up-pct">${uptimePctText}</span>
    </div>
    <div class="bars" id="bars" role="list" aria-label="${escapeHtml(d.uptime24h)}">${barsHtml}</div>
    <div class="up-axis">
      <span data-i="a2">${escapeHtml(d.ago24h)}</span>
      <span class="up-read${status.online ? '' : ' up-read--down'}" id="up-read">${escapeHtml(defaultReadout)}</span>
      <span data-i="nw">${escapeHtml(d.now)}</span>
    </div>
  </div>
</main>
<footer class="site-footer">
  <span>mc.dahdor.gg/status</span>
  <span data-i="em">${escapeHtml(d.externalRelayMonitor)}</span>
</footer>
<script>${clientScript}</script>
</body>
</html>`;
}

export function renderModsPage(lang: Lang, artifacts: ModArtifacts, config: AppConfig): string {
  const d = COPY[lang];
  const mcVersion = config.fallbackEdition.replace(/^Java\s+/i, '').trim() || '26.4.1';
  const fabricLabel = `Fabric ${mcVersion}`;
  const manualNoteEn = `${COPY.en.modsManualNotePrefix} (${fabricLabel}).`;
  const manualNoteEs = `${COPY.es.modsManualNotePrefix} (${fabricLabel}).`;
  const manualNote = lang === 'es' ? manualNoteEs : manualNoteEn;
  const discordHref = escapeHtml(config.discordUrl);
  const discordLabel = escapeHtml(displayUrl(config.discordUrl));

  const mrpackAction = artifacts.mrpack
    ? `<a class="btn-primary" href="${escapeHtml(artifacts.mrpack.href)}" download>${DOWNLOAD_SVG}<span data-i="dm">${escapeHtml(d.modsDownloadMrpack)}</span></a>
      <div class="mod-meta"><span class="mod-file" title="${escapeHtml(artifacts.mrpack.filename)}">${escapeHtml(artifacts.mrpack.filename)}</span><span class="mod-size">${escapeHtml(formatBytes(artifacts.mrpack.sizeBytes))}</span></div>`
    : `<button type="button" class="btn-primary btn-off" disabled aria-disabled="true"><span data-i="un">${escapeHtml(d.modsUnavailable)}</span></button>
      <div class="mod-meta"><span class="mod-file">&mdash;</span></div>`;

  const zipAction = artifacts.zip
    ? `<a class="btn-ghost" href="${escapeHtml(artifacts.zip.href)}" download>${DOWNLOAD_SVG}<span data-i="dz">${escapeHtml(d.modsDownloadZip)}</span></a>
      <div class="mod-meta"><span class="mod-file" title="${escapeHtml(artifacts.zip.filename)}">${escapeHtml(artifacts.zip.filename)}</span><span class="mod-size">${escapeHtml(formatBytes(artifacts.zip.sizeBytes))}</span></div>`
    : `<button type="button" class="btn-ghost btn-off" disabled aria-disabled="true"><span data-i="un">${escapeHtml(d.modsUnavailable)}</span></button>
      <div class="mod-meta"><span class="mod-file">&mdash;</span></div>`;

  const initPayload = safeJsonForScript({ lang });
  const clientDict = safeJsonForScript({
    en: {
      t: COPY.en.modsTitle,
      ll: COPY.en.langLabel,
      ns: COPY.en.navStatus,
      rc: COPY.en.modsRecommended,
      ml: COPY.en.modsManual,
      pn: COPY.en.modsPrismNote,
      mn: manualNoteEn,
      dm: COPY.en.modsDownloadMrpack,
      dz: COPY.en.modsDownloadZip,
      un: COPY.en.modsUnavailable,
    },
    es: {
      t: COPY.es.modsTitle,
      ll: COPY.es.langLabel,
      ns: COPY.es.navStatus,
      rc: COPY.es.modsRecommended,
      ml: COPY.es.modsManual,
      pn: COPY.es.modsPrismNote,
      mn: manualNoteEs,
      dm: COPY.es.modsDownloadMrpack,
      dz: COPY.es.modsDownloadZip,
      un: COPY.es.modsUnavailable,
    },
  });

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(d.modsTitle)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>${MODS_CSS}</style>
</head>
<body>
<header class="site-nav">
  <a class="nav-back" href="/"><span aria-hidden="true">&larr;</span><svg class="brand-mark brand-mark--sm" viewBox="6 18 250 112" fill="none" aria-hidden="true">${DDR_MARK_BASE}</svg><span>mc.dahdor.gg</span></a>
  <div class="nav-right">
    <button type="button" class="lang-btn" id="lang-btn" aria-label="${escapeHtml(d.langLabel)}">${GLOBE_SVG}<span id="lang-code">${lang.toUpperCase()}</span></button>
  </div>
</header>
<main class="mods-main">
  <section class="mods-head">
    <div class="mods-head-top">
      <div class="mods-title-group">
        <h1 class="mods-title">Mods</h1>
        <span class="mods-sub">${escapeHtml(config.serverName)}</span>
      </div>
      <span class="ver-chip">${escapeHtml(fabricLabel)}</span>
    </div>
    <svg class="katana-rule" viewBox="0 0 76 6" fill="none" aria-hidden="true"><path d="M0 4.8Q36 3.5 68 1.2L76 .2 68 2.6Q36 4.6 0 5.4Z" fill="#C8102E"/></svg>
  </section>
  <section class="mods-grid" aria-label="Modpack downloads">
    <article class="mod-card mod-card--rec">
      <div class="mod-top">
        <div class="mod-head">
          <h2 class="mod-name">Prism / Modrinth</h2>
          <span class="mod-tag mod-tag--rec" data-i="rc">${escapeHtml(d.modsRecommended)}</span>
        </div>
        <p class="mod-note" data-i="pn">${escapeHtml(d.modsPrismNote)}</p>
      </div>
      <div class="mod-foot">${mrpackAction}</div>
    </article>
    <article class="mod-card">
      <div class="mod-top">
        <div class="mod-head">
          <h2 class="mod-name">SKLauncher / Official</h2>
          <span class="mod-tag" data-i="ml">${escapeHtml(d.modsManual)}</span>
        </div>
        <p class="mod-note" data-i="mn">${escapeHtml(manualNote)}</p>
      </div>
      <div class="mod-foot">${zipAction}</div>
    </article>
  </section>
  <div class="mods-strip">
    <span>Sodium &middot; Lithium &middot; Distant Horizons &middot; Simple Voice Chat &middot; Iris</span>
    <span class="mods-links">
      <a href="/status" data-i="ns">${escapeHtml(d.navStatus)}</a>
      <a href="${discordHref}" rel="noopener noreferrer">${discordLabel}</a>
    </span>
  </div>
</main>
<footer class="site-footer">
  <span>mc.dahdor.gg/mods</span>
  <a href="${discordHref}" rel="noopener noreferrer">${discordLabel}</a>
</footer>
<script>(()=>{const S=${initPayload},D=${clientDict},K='dahdor-lang';let L=S.lang;const q=new URLSearchParams(location.search).get('lang');if(!q){try{const v=localStorage.getItem(K);if(v==='en'||v==='es')L=v}catch{}}const $=id=>document.getElementById(id);function A(l){L=l;const c=D[l];document.documentElement.lang=l;document.title=c.t;document.querySelectorAll('[data-i]').forEach(e=>{const k=e.dataset.i;if(k&&c[k])e.textContent=c[k]});$('lang-code').textContent=l.toUpperCase();$('lang-btn').setAttribute('aria-label',c.ll)}if(L!==S.lang)A(L);$('lang-btn').addEventListener('click',e=>{const n=L==='en'?'es':'en';try{localStorage.setItem(K,n)}catch{}A(n);if(e.detail>0)e.currentTarget.blur()})})();</script>
</body>
</html>`;
}
