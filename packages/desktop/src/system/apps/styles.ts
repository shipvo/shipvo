// The system apps' own CSS, injected once as <style data-sd-sys-apps>. Every colour comes from the frame's --sd-* variables with a plain
// fallback, so the apps also render under the default chrome. A 4/8px grid, 28px controls, OS flavour through [data-os].
export const SYSTEM_APPS_CSS = `
.sa{--a-bg:var(--sd-bg,#fff);--a-fg:var(--sd-fg,#1b1b1f);--a-dim:var(--sd-dim,#666b75);--a-border:var(--sd-border,#d5d8de);--a-hover:var(--sd-hover,rgba(0,0,0,.07));
--a-field:var(--sd-field,#fff);--a-btn:var(--sd-btn,#f2f3f6);--a-side:var(--sd-side,#f3f4f7);--a-bar:var(--sd-menu-bg,#f8f9fb);--a-acc:var(--sd-accent,#2f6fe4);--a-accfg:var(--sd-accent-fg,#fff);
--a-sel:color-mix(in srgb,var(--a-acc) 16%,transparent);--a-r:var(--sd-radius,8px);--a-cr:4px;--a-font:var(--sd-font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);--a-ok:#2e9d57;--a-bad:#d64a4a;--a-shadow:var(--sd-shadow,0 4px 16px rgba(0,0,0,.18))}
.sa[data-dark="true"]{--a-bg:var(--sd-bg,#232428);--a-fg:var(--sd-fg,#ececf0);--a-dim:var(--sd-dim,#a0a4ae);--a-border:var(--sd-border,#3c3f47);--a-hover:var(--sd-hover,rgba(255,255,255,.09));
--a-field:var(--sd-field,#2c2e34);--a-btn:var(--sd-btn,#34373e);--a-side:var(--sd-side,#292b30);--a-bar:var(--sd-menu-bg,#2a2c31);--a-acc:var(--sd-accent,#5b95f5);--a-accfg:var(--sd-accent-fg,#0b1220)}
.sa[data-dark="true"]{color-scheme:dark}.sa[data-dark="false"]{color-scheme:light}
.sa[data-os="mac"]{--a-cr:6px}.sa[data-os="linux"]{--a-cr:8px}
.sa{position:absolute;inset:0;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--a-bg);color:var(--a-fg);font:13px/1.4 var(--a-font);user-select:none;-webkit-user-select:none;outline:0}
.sa[data-os="linux"]{font-size:14px}
.sa *,.sa *::before,.sa *::after{box-sizing:border-box}
.sa :focus-visible{outline:2px solid var(--a-acc);outline-offset:1px}
.sa input,.sa textarea,.sa select,.sa button{font:inherit;color:inherit}
.sa [hidden]{display:none!important}
.sa-glyph{display:block;flex:none}.sa-ico{display:inline-flex;flex:none;align-items:center;justify-content:center}
.sa-grow{flex:1 1 auto;min-width:0}.sa-dim{color:var(--a-dim)}.sa-err{color:var(--a-bad)!important}.sa-ok{color:var(--a-ok)}.sa-center{justify-content:center;text-align:center}
.sa-ellipsis{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa-group{display:flex;align-items:center;gap:4px;flex:none}
/* buttons */
.sa-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:28px;height:28px;padding:0 6px;border:1px solid transparent;border-radius:var(--a-cr);background:transparent;color:var(--a-fg);cursor:default;white-space:nowrap;transition:background .12s,border-color .12s,filter .12s}
.sa-btn:hover:not(:disabled){background:var(--a-hover)}.sa-btn:active:not(:disabled){filter:brightness(.92)}
.sa-btn:disabled{opacity:.4}.sa-btn[aria-pressed="true"]{background:var(--a-sel);color:var(--a-acc)}
.sa-btn-text{padding:0 12px;border-color:var(--a-border);background:var(--a-btn)}
.sa-btn-text:hover:not(:disabled){background:var(--a-hover)}
.sa-btn-primary,.sa-btn-text.sa-btn-primary{background:var(--a-acc);border-color:var(--a-acc);color:var(--a-accfg)}
.sa-btn-primary:hover:not(:disabled){background:var(--a-acc);filter:brightness(1.1)}
.sa-btn-small{min-width:22px;height:22px;padding:0 3px}
.sa-link{border:0;background:transparent;color:var(--a-acc);padding:2px 6px;border-radius:4px;cursor:default;font-size:12px;white-space:nowrap}.sa-link:hover{background:var(--a-hover)}
.sa-btn-label{pointer-events:none}
/* fields */
.sa .sa-input,.sa .sa-select{height:28px;min-width:0;padding:0 8px;border:1px solid var(--a-border);border-radius:var(--a-cr);background:var(--a-field);color:var(--a-fg);user-select:text;-webkit-user-select:text}
.sa-select{padding-right:4px;user-select:none}
.sa .sa-input:focus{outline:0;border-color:var(--a-acc);box-shadow:0 0 0 1px var(--a-acc)}
.sa .sa-input::placeholder{color:var(--a-dim)}
.sa .sa-input[type=number]{width:96px}.sa-num{width:120px!important}
.sa-seg{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--a-border);border-radius:calc(var(--a-cr) + 2px);background:var(--a-btn)}
.sa-seg-item{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 10px;border:0;border-radius:var(--a-cr);background:transparent;color:var(--a-fg);cursor:default;transition:background .12s}
.sa-seg-item:hover:not(:disabled){background:var(--a-hover)}.sa-seg-item[aria-checked="true"]{background:var(--a-acc);color:var(--a-accfg)}.sa-seg-item:disabled{opacity:.45}
.sa-seg-icons .sa-seg-item{padding:0 6px}
.sa-switch{position:relative;flex:none;width:40px;height:22px;padding:0;border:1px solid var(--a-border);border-radius:11px;background:var(--a-btn);cursor:default;transition:background .15s,border-color .15s}
.sa-switch-knob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--a-dim);transition:transform .15s,background .15s}
.sa-switch[aria-checked="true"]{background:var(--a-acc);border-color:var(--a-acc)}.sa-switch[aria-checked="true"] .sa-switch-knob{transform:translateX(18px);background:var(--a-accfg)}
.sa .sa-range{border:0;padding:0;border-radius:0;-webkit-appearance:none;appearance:none;width:100%;height:20px;margin:0;background:transparent;cursor:default}
.sa-range::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(to right,var(--a-acc) var(--val,50%),var(--a-border) var(--val,50%))}
.sa-range::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;margin-top:-6px;border-radius:50%;background:var(--a-bg);border:2px solid var(--a-acc);box-shadow:0 1px 3px rgba(0,0,0,.25)}
.sa-range::-moz-range-track{height:4px;border-radius:2px;background:var(--a-border)}.sa-range::-moz-range-progress{height:4px;border-radius:2px;background:var(--a-acc)}
.sa-range::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:var(--a-bg);border:2px solid var(--a-acc)}
.sa-range-wrap{display:flex;align-items:center;gap:12px;width:260px;max-width:100%}.sa-range-val{width:40px;text-align:right;color:var(--a-dim);font-variant-numeric:tabular-nums}
/* toolbar, status, sidebar */
.sa-bar{display:flex;align-items:center;gap:8px;flex:none;min-height:44px;padding:6px 12px;background:var(--a-bar);border-bottom:1px solid var(--a-border);min-width:0}
.sa-bar-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;text-align:center;display:flex;align-items:center;justify-content:center;gap:6px}
.sa[data-os="windows"] .sa-bar-title,.sa[data-os="linux"] .sa-bar-title{justify-content:flex-start;text-align:left}
.sa-status{display:flex;align-items:center;gap:12px;flex:none;min-height:28px;padding:4px 12px;border-top:1px solid var(--a-border);background:var(--a-bar);color:var(--a-dim);font-size:12px;min-width:0;overflow:hidden;white-space:nowrap}
.sa-status[data-error="true"]{color:var(--a-bad)}
.sa-side{display:flex;flex-direction:column;gap:2px;flex:none;width:200px;padding:8px;overflow:auto;background:var(--a-side);border-right:1px solid var(--a-border)}
.sa[data-os="mac"] .sa-side{padding-top:12px}
.sa-side-title{padding:8px 8px 4px;font-size:11px;font-weight:600;letter-spacing:.02em;color:var(--a-dim);text-transform:uppercase}
.sa[data-os="mac"] .sa-side-title{text-transform:none;letter-spacing:0}
.sa-side-gap{flex:1 1 auto;min-height:8px}
.sa-side-item{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:4px 8px;border:0;border-radius:var(--a-cr);background:transparent;color:var(--a-fg);text-align:left;cursor:default;transition:background .12s}
.sa-side-item:hover{background:var(--a-hover)}
.sa-side-item[aria-current="page"],.sa-side-item[aria-current="true"]{background:var(--a-sel);color:var(--a-fg);font-weight:600}
.sa[data-os="windows"] .sa-side-item[aria-current="page"]{position:relative}
.sa[data-os="windows"] .sa-side-item[aria-current="page"]::before{content:"";position:absolute;left:0;top:8px;bottom:8px;width:3px;border-radius:2px;background:var(--a-acc)}
.sa[data-os="mac"] .sa-side-item[aria-current="page"]{background:var(--a-acc);color:var(--a-accfg)}
.sa[data-os="linux"] .sa-side-item{border-radius:8px}
.sa-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:160px;padding:24px;text-align:center;color:var(--a-dim)}
.sa-empty strong{color:var(--a-fg);font-size:14px}.sa-empty-sm{min-height:0;padding:16px}.sa-empty-icon{display:inline-flex;opacity:.6}
.sa-dot{display:inline-block;flex:none;width:8px;height:8px;border-radius:50%;background:var(--a-acc)}
.sa-avatar{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border-radius:50%;background:var(--a-acc);color:var(--a-accfg);font-size:20px;font-weight:600;flex:none}
/* Files */
.sa-files-top{flex:none}.sa-files-bar{flex-wrap:wrap;row-gap:6px}
.sa-pathwrap{position:relative;flex:1 1 160px;min-width:80px;height:30px;display:flex;align-items:center}
.sa-crumbs{display:flex;align-items:center;gap:2px;min-width:0;max-width:100%;height:100%;padding:0 4px;border:0;background:transparent;overflow:hidden;position:relative;z-index:1;pointer-events:none;flex:0 1 auto}
.sa-crumbs>*{pointer-events:auto}
.sa-crumbs-fill{position:absolute;inset:0;border:1px solid var(--a-border);border-radius:var(--a-cr);background:var(--a-field)}
.sa-crumb{height:22px;padding:0 6px;border:0;border-radius:4px;background:transparent;cursor:default;white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis}.sa-crumb:hover{background:var(--a-hover)}.sa-crumb[aria-current="page"]{font-weight:600}
.sa-crumb-sep{display:inline-flex;color:var(--a-dim)}
.sa-pathinput{width:100%}
.sa-files-body{display:flex;flex:1 1 auto;min-height:0}.sa-files-side{width:184px}
.sa-files-main{flex:1 1 auto;min-width:0;min-height:0;display:flex;background:var(--a-bg)}
.sa-files-list{flex:1 1 auto;min-width:0;overflow:auto;outline:0;padding:4px}
.sa-files-list[data-view="grid"]{padding:12px}
.sa-frow{display:grid;grid-template-columns:minmax(120px,1fr) 156px 112px 80px;align-items:center;min-height:32px;padding:0 8px;border-radius:var(--a-cr);cursor:default}
.sa-frow[role=option]:hover{background:var(--a-hover)}
.sa-frow[aria-selected="true"]{background:var(--a-sel)}
.sa-files-list:focus-visible .sa-frow[data-cursor="true"]{outline:2px solid var(--a-acc);outline-offset:-2px}
.sa-fheader{position:sticky;top:0;z-index:1;min-height:28px;background:var(--a-bg);border-bottom:1px solid var(--a-border);border-radius:0;color:var(--a-dim);font-size:12px}
.sa-fcell{display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa-fhead{height:100%;padding:0;border:0;background:transparent;color:inherit;text-align:left;cursor:default}.sa-fhead:hover{color:var(--a-fg)}
.sa-fcell-size{justify-content:flex-end;padding-right:8px}.sa-fcell-kind,.sa-fcell-mod{color:var(--a-dim)}
.sa-fname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa-fileicon{display:inline-flex;flex:none;color:var(--a-dim)}.sa-fileicon-dir{color:#d9962b}
.sa-sortmark{display:inline-flex}
.sa .sa-rename{height:24px;width:100%;min-width:60px}
.sa-fgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:4px;align-content:start}
.sa-fgrid .sa-frow{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:4px;min-height:96px;padding:8px 4px;text-align:center}
.sa-fgrid .sa-fname{max-width:88px;white-space:normal;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.sa-ftile{display:flex;align-items:center;justify-content:center;width:64px;height:52px}.sa-thumb{max-width:64px;max-height:52px;border-radius:3px;object-fit:cover;box-shadow:0 0 0 1px var(--a-border)}
@media (max-width:620px){.sa-frow{grid-template-columns:minmax(100px,1fr) 80px}.sa-fcell-mod,.sa-fcell-kind{display:none}.sa-files-side{width:150px}}
@media (max-width:520px){.sa-files-side{display:none}}
/* Calculator */
.sa-calculator{background:var(--a-bg)}
.sa-calc-head{display:flex;align-items:center;gap:8px;padding:8px 12px 0;flex:none}.sa-calc-mode{font-weight:600}
.sa-calc-screen{flex:none;display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-end;min-height:72px;padding:4px 16px 8px}
.sa-calc-expr{min-height:20px;color:var(--a-dim);font-size:13px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa-calc-display{max-width:100%;font-size:44px;font-weight:600;line-height:1.1;font-variant-numeric:tabular-nums;overflow:hidden;white-space:nowrap;user-select:text}
.sa-calc-display[data-len="m"]{font-size:36px}.sa-calc-display[data-len="l"]{font-size:28px}.sa-calc-display[data-len="xl"]{font-size:22px}.sa-calc-display[data-error]{color:var(--a-bad);font-size:24px}
.sa-calc-keys{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:minmax(0,1fr);gap:4px;padding:8px 12px 12px}
.sa-calc-keys[data-layout="compact"]{grid-template-columns:repeat(4,1fr);gap:8px;padding:12px;background:var(--a-bg)}
.sa-calc-key{min-height:0;border:1px solid var(--a-border);border-radius:var(--a-cr);background:var(--a-btn);font-size:17px;cursor:default;transition:background .1s,filter .1s}
.sa-calc-key:hover{background:var(--a-hover)}.sa-calc-key:active{filter:brightness(.9)}
.sa-calc-num{background:var(--a-field);font-weight:600}.sa-calc-op,.sa-calc-fn{color:var(--a-fg)}
.sa-calc-eq{background:var(--a-acc);border-color:var(--a-acc);color:var(--a-accfg);font-weight:600}.sa-calc-eq:hover{background:var(--a-acc);filter:brightness(1.1)}
.sa-calc-wide{grid-column:span 2}
.sa[data-os="mac"] .sa-calc-keys[data-layout="compact"] .sa-calc-key{border-radius:999px;border:0;font-size:20px;min-height:0;background:color-mix(in srgb,var(--a-fg) 18%,transparent)}
.sa[data-os="mac"] .sa-calc-keys[data-layout="compact"] .sa-calc-num{background:color-mix(in srgb,var(--a-fg) 10%,transparent)}
.sa[data-os="mac"] .sa-calc-keys[data-layout="compact"] .sa-calc-op,.sa[data-os="mac"] .sa-calc-keys[data-layout="compact"] .sa-calc-eq{background:#ff9f0a;color:#fff}
.sa[data-os="mac"] .sa-calc-keys[data-layout="compact"] .sa-calc-wide{border-radius:999px;text-align:left;padding-left:20px}
.sa-calc-history{position:absolute;right:0;top:44px;bottom:0;width:min(280px,100%);display:flex;flex-direction:column;gap:2px;padding:8px;overflow:auto;background:var(--a-bar);border-left:1px solid var(--a-border);box-shadow:var(--a-shadow);z-index:2}
.sa-calc-history[hidden]{display:none}
.sa-calc-histhead{display:flex;align-items:center;justify-content:space-between;padding:4px 4px 8px}
.sa-calc-histitem{display:flex;flex-direction:column;align-items:flex-end;gap:2px;padding:6px 8px;border:0;border-radius:var(--a-cr);background:transparent;cursor:default;text-align:right}.sa-calc-histitem:hover{background:var(--a-hover)}.sa-calc-histitem strong{font-size:18px}
/* Terminal */
.sa-terminal{background:#14161a;color:#d8dbe2;font-family:ui-monospace,"Cascadia Mono","SF Mono",Menlo,Consolas,"Liberation Mono",monospace;--a-dim:#8b93a3;--a-fg:#d8dbe2;--a-acc:#7cc4ff}
.sa-terminal[data-dark="false"][data-os="mac"]{background:#fbfbfc;color:#1e2128;--a-dim:#6b7280;--a-fg:#1e2128}
.sa-term-scroll{flex:1 1 auto;min-height:0;overflow:auto;padding:8px 12px;font-size:13px;line-height:1.5;user-select:text;-webkit-user-select:text}
.sa-term-row{white-space:pre-wrap;word-break:break-word;min-height:1.5em}.sa-term-cmd{color:inherit}.sa-term-err{color:#ff8a80}
.sa-term-line{display:flex;align-items:baseline;gap:0}.sa-term-prompt{flex:none;color:#7ee0a1;white-space:pre}
.sa .sa-term-input{border:0;border-radius:0;flex:1 1 auto;min-width:40px;padding:0;border:0;background:transparent;color:inherit;font:inherit;outline:0;caret-color:var(--a-acc)}
/* Photos */
.sa-ph-body{display:flex;flex:1 1 auto;min-height:0}
.sa-ph-strip{flex:none;display:flex;flex-direction:column;gap:6px;width:96px;padding:8px;overflow:auto;background:var(--a-side);border-right:1px solid var(--a-border)}.sa-ph-strip[hidden]{display:none}
.sa-ph-thumb{flex:none;display:flex;align-items:center;justify-content:center;width:100%;height:64px;padding:0;border:2px solid transparent;border-radius:var(--a-cr);background:var(--a-hover);overflow:hidden;cursor:default;color:var(--a-dim)}
.sa-ph-thumb img{width:100%;height:100%;object-fit:cover;display:block}.sa-ph-thumb[aria-selected="true"]{border-color:var(--a-acc)}
.sa-ph-stage{position:relative;flex:1 1 auto;min-width:0;display:flex;align-items:center;justify-content:center;overflow:hidden;background:var(--a-field);outline:0}
.sa-ph-stage[data-view]{}
.sa-ph-img{max-width:100%;max-height:100%;object-fit:contain;user-select:none;-webkit-user-drag:none;transition:transform .12s ease-out}.sa-ph-img[data-fit="false"]{max-width:none;max-height:none;cursor:grab;transition:none}
.sa-zoomlabel{min-width:56px}
/* Notes */
.sa-notes-area{flex:1 1 auto;min-height:0;width:100%;padding:16px 20px;border:0;border-radius:0;background:var(--a-bg);color:var(--a-fg);resize:none;outline:0;font:14px/1.6 var(--a-font);user-select:text;-webkit-user-select:text}
.sa-notes-name .sa-dot{margin-right:2px}
/* Calendar */
.sa-cal-bar{gap:8px}.sa-cal-title{font-size:16px;font-weight:600;min-width:0;white-space:nowrap}
.sa-cal-body{display:flex;flex:1 1 auto;min-height:0}
.sa-cal-grid{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;padding:8px 12px 12px;outline:0}
.sa-cal-dows{display:grid;grid-template-columns:repeat(7,1fr);padding-bottom:4px}.sa-cal-dow{padding:4px 8px;color:var(--a-dim);font-size:12px;font-weight:600}
.sa-cal-cells{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:repeat(7,1fr);grid-template-rows:repeat(6,1fr);gap:0;border:1px solid var(--a-border);border-radius:var(--a-cr);overflow:hidden}
.sa-cal-cell{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:4px;min-height:0;padding:6px 8px;border:0;border-right:1px solid var(--a-border);border-bottom:1px solid var(--a-border);background:var(--a-bg);cursor:default;text-align:left}
.sa-cal-cell:hover{background:var(--a-hover)}.sa-cal-cell[data-out="true"]{color:var(--a-dim);background:var(--a-side)}
.sa-cal-cell[aria-selected="true"]{box-shadow:inset 0 0 0 2px var(--a-acc)}
.sa-cal-num{display:inline-flex;align-items:center;justify-content:center;min-width:24px;height:24px;border-radius:12px;font-variant-numeric:tabular-nums}
.sa-cal-cell[data-today="true"] .sa-cal-num{background:var(--a-acc);color:var(--a-accfg);font-weight:600}
.sa-cal-dots{display:flex;gap:3px}.sa-cal-dots i{width:6px;height:6px;border-radius:50%;background:var(--a-acc)}
.sa-cal-side{flex:none;width:260px;display:flex;flex-direction:column;gap:8px;padding:12px;overflow:auto;border-left:1px solid var(--a-border);background:var(--a-side)}
.sa-cal-day{margin:0 0 4px;font-size:14px}
.sa-cal-events{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.sa-cal-event{display:flex;align-items:center;gap:8px;padding:4px 4px 4px 8px;border-left:3px solid var(--a-acc);border-radius:var(--a-cr);background:var(--a-bg)}.sa-cal-time{color:var(--a-dim);font-size:12px;font-variant-numeric:tabular-nums;min-width:44px}.sa-cal-evtitle{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa-cal-add{display:flex;flex-direction:column;gap:8px;margin-top:auto;padding-top:8px}.sa-cal-timein{width:100%!important}
@media (max-width:640px){.sa-cal-side{width:200px}}
@media (max-width:520px){.sa-cal-side{display:none}}
/* Clock */
.sa-clock-tabs{display:flex;justify-content:center;flex:none;padding:12px}.sa-clock-tabs .sa-seg-item{padding:0 8px;gap:4px}
.sa-clock-view{flex:1 1 auto;min-height:0;overflow:auto;padding:0 16px 16px;display:flex;flex-direction:column;gap:12px}
.sa-clock-hero{display:flex;flex-direction:column;align-items:center;gap:4px;padding:16px 0 8px}
.sa-clock-big{font-size:48px;font-weight:300;line-height:1.1;font-variant-numeric:tabular-nums}.sa-clock-mono{font-variant-numeric:tabular-nums}
.sa-clock-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;border:1px solid var(--a-border);border-radius:var(--a-r);overflow:hidden}
.sa-clock-row{display:flex;align-items:center;gap:12px;min-height:48px;padding:8px 12px;border-bottom:1px solid var(--a-border);background:var(--a-field)}.sa-clock-row:last-child{border-bottom:0}
.sa-clock-row .sa-grow{display:flex;flex-direction:column}.sa-clock-off{font-size:12px}.sa-clock-t{font-size:20px;font-weight:500;font-variant-numeric:tabular-nums}
.sa-clock-add{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.sa-clock-add.sa-center{justify-content:center}.sa-clock-num{width:72px!important}
/* Camera */
.sa-camera{background:#101114;color:#eceef2;--a-bg:#101114;--a-fg:#eceef2;--a-dim:#9aa0ac;--a-border:#2d3036;--a-hover:rgba(255,255,255,.12);--a-btn:#24262c;--a-field:#1b1d22;--a-bar:#17181c;--a-sel:rgba(255,255,255,.16)}
.sa-cam-stage{flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center;padding:12px;background:#08090b}
.sa-cam-frame{position:relative;width:100%;height:100%;border-radius:var(--a-r);overflow:hidden;background:#000}
.sa-cam-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:contain}
.sa-cam-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}.sa-cam-flash-go{animation:sa-flash .45s ease-out}
@keyframes sa-flash{0%{opacity:.95}100%{opacity:0}}
.sa-cam-count{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:96px;font-weight:200;color:#fff;text-shadow:0 2px 16px rgba(0,0,0,.6);pointer-events:none}
.sa-cam-rec{position:absolute;left:12px;top:12px;padding:2px 10px;border-radius:12px;background:rgba(0,0,0,.6);color:#ff6b6b;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums}.sa-cam-rec[hidden]{display:none}
.sa-cam-sim{position:absolute;right:10px;bottom:8px;font-size:11px;color:rgba(255,255,255,.8);text-shadow:0 1px 3px rgba(0,0,0,.7);pointer-events:none}
.sa-cam-blocked{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center;background:#16171b;color:#eceef2}
.sa-cam-blocked .sa-dim{max-width:340px}
.sa-cam-controls{flex:none;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;background:#101114}
.sa-cam-controls>.sa-shutter{order:0}
.sa-cam-side{display:flex;align-items:center;gap:8px;flex:1 1 0;min-width:0}.sa-cam-side:first-child{order:-1}.sa-cam-right{justify-content:flex-end;flex-wrap:wrap}
.sa-shutter{position:relative;width:60px;height:60px;padding:0;border:3px solid #fff;border-radius:50%;background:transparent;cursor:default}
.sa-shutter-core{position:absolute;inset:4px;border-radius:50%;background:#fff;transition:transform .1s,background .15s,border-radius .15s}
.sa-shutter:hover:not(:disabled) .sa-shutter-core{transform:scale(.94)}.sa-shutter:active:not(:disabled) .sa-shutter-core{transform:scale(.84)}
.sa-shutter-video .sa-shutter-core{background:#e5484d}.sa-shutter-rec .sa-shutter-core{border-radius:8px;transform:scale(.55)}.sa-shutter:disabled{opacity:.4}
.sa-cam-strip{flex:none;display:flex;align-items:center;gap:8px;min-height:64px;padding:8px 12px;overflow-x:auto;background:#17181c;border-top:1px solid #2d3036}
.sa-cam-thumb{flex:none;display:flex;align-items:center;justify-content:center;width:64px;height:44px;padding:0;border:1px solid #3a3d44;border-radius:var(--a-cr);background:#24262c;overflow:hidden;cursor:default;color:#9aa0ac}.sa-cam-thumb:hover{border-color:#fff}
.sa-cam-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.sa-camera .sa-status{background:#17181c}
.sa-camera .sa-select{background:#24262c}
/* Browser */
.sa-br-tabs{display:flex;align-items:flex-end;gap:2px;flex:none;padding:6px 8px 0;background:var(--a-side);border-bottom:1px solid var(--a-border);min-height:38px;overflow:hidden}
.sa-br-tab{position:relative;display:flex;align-items:center;min-width:0;flex:0 1 200px;height:32px;border-radius:var(--a-cr) var(--a-cr) 0 0;border:1px solid transparent;border-bottom:0;margin-bottom:-1px}
.sa-br-tab[data-selected="true"]{background:var(--a-bar);border-color:var(--a-border)}
.sa-br-tab:not([data-selected="true"]):hover{background:var(--a-hover)}
.sa-br-tabbtn{display:flex;align-items:center;gap:6px;flex:1 1 auto;min-width:0;height:100%;padding:0 4px 0 10px;border:0;background:transparent;text-align:left;cursor:default}
.sa-br-tabtitle{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.sa-br-tabclose{flex:none;margin-right:4px}.sa-br-newtab{align-self:center;margin-left:4px}
.sa[data-os="linux"] .sa-br-tabs{order:2}.sa[data-os="linux"] .sa-br-bar{order:1}.sa[data-os="linux"] .sa-br-progress{order:1}.sa[data-os="linux"] .sa-br-marks{order:3}.sa[data-os="linux"] .sa-br-view{order:4}.sa[data-os="linux"] .sa-br-status{order:5}
.sa-br-bar{min-height:44px}
.sa-br-field{display:flex;align-items:center;gap:4px;flex:1 1 auto;min-width:80px;height:30px;padding:0 4px 0 10px;border:1px solid var(--a-border);border-radius:15px;background:var(--a-field)}
.sa-br-field:focus-within{border-color:var(--a-acc);box-shadow:0 0 0 1px var(--a-acc)}
.sa-br-lock{display:inline-flex;color:var(--a-dim);flex:none}
.sa-br-url:focus-visible,.sa-br-search:focus-visible{outline:0}
.sa .sa-br-url{flex:1 1 auto;height:26px;border:0;border-radius:0;background:transparent;padding:0 4px;box-shadow:none!important}
.sa-br-star[aria-pressed="true"]{color:#e0a100}
.sa-br-progress{position:relative;flex:none;height:2px;background:transparent;overflow:hidden}.sa-br-progress[hidden]{display:none}
.sa-br-progress i{position:absolute;top:0;bottom:0;width:35%;background:var(--a-acc);animation:sa-prog 1.1s ease-in-out infinite}
@keyframes sa-prog{0%{left:-35%}100%{left:100%}}
.sa-br-marks{display:flex;align-items:center;gap:4px;flex:none;min-height:30px;padding:2px 8px;border-bottom:1px solid var(--a-border);background:var(--a-bar);overflow:hidden}.sa-br-marks[hidden]{display:none}
.sa-br-mark{display:inline-flex;align-items:center;gap:6px;height:24px;max-width:160px;padding:0 8px;border:0;border-radius:var(--a-cr);background:transparent;cursor:default;font-size:12px;white-space:nowrap;overflow:hidden}.sa-br-mark span{overflow:hidden;text-overflow:ellipsis}.sa-br-mark:hover{background:var(--a-hover)}
.sa-br-view{position:relative;flex:1 1 auto;min-height:0;background:var(--a-bg)}
.sa-br-frame{position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff}.sa-br-frame[hidden]{display:none}
.sa-br-panel{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center;overflow:auto}
.sa-br-panel strong{font-size:18px}.sa-br-panel .sa-dim{max-width:440px}.sa-br-panel-actions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;justify-content:center}
.sa-br-start{position:absolute;inset:0;overflow:auto;display:flex;justify-content:center;background:var(--a-bg)}
.sa-br-start-in{width:min(560px,100%);display:flex;flex-direction:column;gap:20px;padding:48px 24px 24px}
.sa-br-start-title{margin:0;text-align:center;font-size:28px;font-weight:300}
.sa-br-searchwrap{display:flex;align-items:center;gap:8px;height:44px;padding:0 16px;border:1px solid var(--a-border);border-radius:22px;background:var(--a-field);color:var(--a-dim)}
.sa-br-searchwrap:focus-within{border-color:var(--a-acc);box-shadow:0 0 0 1px var(--a-acc)}
.sa .sa-br-search{border:0;border-radius:0;padding:0;flex:1 1 auto;height:100%;border:0;background:transparent;box-shadow:none!important;font-size:15px;color:var(--a-fg)}
.sa-br-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
.sa-br-tile{display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px 8px;border:0;border-radius:var(--a-r);background:transparent;cursor:default;font-size:12px;text-align:center}.sa-br-tile:hover{background:var(--a-hover)}
.sa-br-tile-ico{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;background:var(--a-sel);color:var(--a-acc);font-size:18px;font-weight:600}
.sa-br-recent{display:flex;flex-direction:column;gap:2px}.sa-br-recentitem{display:flex;gap:12px;justify-content:space-between;padding:6px 10px;border:0;border-radius:var(--a-cr);background:transparent;cursor:default;text-align:left;overflow:hidden}.sa-br-recentitem:hover{background:var(--a-hover)}
.sa-br-recentitem span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa-br-sim{text-align:center;margin:0;font-size:12px}
.sa-br-hist{position:absolute;right:8px;top:84px;z-index:5;width:min(360px,calc(100% - 16px));max-height:min(420px,calc(100% - 100px));display:flex;flex-direction:column;border:1px solid var(--a-border);border-radius:var(--a-r);background:var(--a-bar);box-shadow:var(--a-shadow)}.sa-br-hist[hidden]{display:none}
.sa-br-histhead{display:flex;align-items:center;justify-content:space-between;padding:8px 8px 8px 12px;border-bottom:1px solid var(--a-border)}
.sa-br-histlist{list-style:none;margin:0;padding:4px;overflow:auto}.sa-br-histitem{display:flex;flex-direction:column;align-items:flex-start;width:100%;padding:6px 8px;border:0;border-radius:var(--a-cr);background:transparent;cursor:default;text-align:left;overflow:hidden}.sa-br-histitem:hover{background:var(--a-hover)}
.sa-br-histtitle,.sa-br-histurl{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sa-br-histurl{font-size:11px}
/* Maps */
.sa-maps{flex-direction:row}
.sa-map-side{width:240px;gap:8px}
.sa-map-search{display:flex;align-items:center;gap:8px;padding:0 0 4px;color:var(--a-dim)}.sa-map-search .sa-input{flex:1 1 auto}
.sa-map-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px;overflow:auto}
.sa-map-place{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:6px 8px;border:0;border-radius:var(--a-cr);background:transparent;text-align:left;cursor:default}.sa-map-place:hover{background:var(--a-hover)}.sa-map-place[aria-selected="true"]{background:var(--a-sel)}
.sa-map-place .sa-grow{display:flex;flex-direction:column;min-width:0}.sa-map-place strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.sa-map-sub{font-size:12px}
.sa-map-pin{display:inline-flex;color:var(--pin,var(--a-acc))}
.sa-map-stage{position:relative;flex:1 1 auto;min-width:0;min-height:0}
.sa-map-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;outline:0}.sa-map-canvas[data-dragging]{cursor:grabbing}
.sa-map-zoom{position:absolute;right:12px;top:12px;flex-direction:column;padding:4px;border:1px solid var(--a-border);border-radius:var(--a-r);background:var(--a-bar);box-shadow:var(--a-shadow)}
.sa-map-coord{position:absolute;left:12px;bottom:12px;padding:2px 8px;border-radius:var(--a-cr);background:var(--a-bar);border:1px solid var(--a-border);font-size:11px;font-variant-numeric:tabular-nums;color:var(--a-dim)}
.sa-map-note{position:absolute;right:12px;bottom:12px;display:flex;gap:8px;max-width:60%;padding:2px 8px;border-radius:var(--a-cr);background:var(--a-bar);border:1px solid var(--a-border);font-size:11px;overflow:hidden;white-space:nowrap}.sa-map-note .sa-dim{overflow:hidden;text-overflow:ellipsis}
.sa-map-banner{position:absolute;left:12px;right:60px;top:12px;display:flex;align-items:center;gap:8px;padding:6px 8px 6px 12px;border:1px solid var(--a-border);border-radius:var(--a-r);background:var(--a-bar);box-shadow:var(--a-shadow)}.sa-map-banner[hidden]{display:none}.sa-map-banner span{flex:1 1 auto}
@media (max-width:560px){.sa-map-side{width:180px}}
/* Settings */
.sa-settings{flex-direction:row}
.sa-set-side{width:220px}
.sa-set-content{flex:1 1 auto;min-width:0;overflow:auto;padding:16px 24px 32px;display:flex;flex-direction:column;gap:16px;outline:0;background:var(--a-bg)}
.sa-set-title{margin:0;font-size:22px;font-weight:600}.sa[data-os="mac"] .sa-set-title{font-size:20px}
.sa-set-h3{margin:0 0 6px;font-size:12px;font-weight:600;color:var(--a-dim)}
.sa-set-group{display:flex;flex-direction:column}
.sa-set-card{display:flex;flex-direction:column;border:1px solid var(--a-border);border-radius:var(--a-r);background:var(--a-field);overflow:hidden}
.sa-set-row{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:52px;padding:8px 16px;border-bottom:1px solid var(--a-border)}.sa-set-row:last-child{border-bottom:0}
.sa-set-label{display:flex;flex-direction:column;gap:2px;min-width:0}.sa-set-label .sa-dim{font-size:12px}.sa-set-name{font-weight:500}
.sa-set-ctl{flex:none;display:flex;align-items:center;max-width:60%}
.sa-set-pad{padding:12px 16px}.sa-set-hero{display:flex;align-items:center;gap:16px;padding:4px 0}
.sa-set-sim{display:flex;gap:8px;margin:0 0 12px;padding:10px 12px;border-radius:var(--a-cr);background:var(--a-sel);line-height:1.5;user-select:text}
.sa-set-sim .sa-ico{margin-top:2px;color:var(--a-acc)}
.sa-set-about{padding:12px 16px}.sa-dl{display:grid;grid-template-columns:120px 1fr;gap:4px 12px;margin:0}.sa-dl dt{color:var(--a-dim)}.sa-dl dd{margin:0;user-select:text}
.sa-set-status{display:flex;align-items:center;gap:8px;margin:0;padding:10px 12px;border-radius:var(--a-cr);background:var(--a-sel)}.sa-set-status.sa-bad{background:color-mix(in srgb,var(--a-bad) 14%,transparent)}
.sa-swatches{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.sa-swatch{display:flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:2px solid transparent;border-radius:50%;background:var(--sw);cursor:default;box-shadow:inset 0 0 0 2px var(--a-field)}
.sa-swatch[aria-checked="true"]{border-color:var(--a-fg)}.sa-swatch:hover{filter:brightness(1.1)}.sa-swatch-auto{font-size:11px;font-weight:700;color:var(--a-accfg)}
.sa-walls{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:12px}
.sa-wall{display:flex;flex-direction:column;gap:6px;padding:4px;border:2px solid transparent;border-radius:var(--a-r);background:transparent;cursor:default;text-align:center}
.sa-wall:hover{background:var(--a-hover)}.sa-wall[aria-checked="true"]{border-color:var(--a-acc)}
.sa-wall-img{display:block;aspect-ratio:16/10;border-radius:var(--a-cr);box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}.sa-wall-name{font-size:12px}
.sa-set-preview{width:min(320px,100%);aspect-ratio:16/9;border-radius:var(--a-r);background:#000}
.sa-note-line{font-size:11px;margin-top:6px}
.sa-set-bigtime{font-size:32px;font-weight:300;font-variant-numeric:tabular-nums}
.sa-battery{height:12px;margin:8px 0;border-radius:6px;background:var(--a-border);overflow:hidden}.sa-battery span{display:block;height:100%;border-radius:6px;background:var(--a-ok);transition:width .3s}.sa-battery span[data-low="true"]{background:var(--a-bad)}
@media (max-width:640px){.sa-set-side{width:56px;padding:8px 4px}.sa-set-side .sa-side-item span:not(.sa-ico){display:none}.sa-set-side .sa-side-title{display:none}.sa-set-side .sa-side-item{justify-content:center}.sa-set-content{padding:12px}.sa-set-ctl{max-width:50%}.sa-set-row{flex-wrap:wrap}}
@media (prefers-reduced-motion:reduce){.sa *{transition:none!important;animation:none!important}}
`;
