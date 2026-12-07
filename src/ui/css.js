export const BASE_CSS = `
:root{--paper:#f5f5f7;--surface:#fff;--ink:#1d1d1f;--quiet:#6e6e73;--faint:#8e8e93;--line:rgba(0,0,0,.08);
--blue:#1d4ed8;--blue-ink:#1e40af;--blue-soft:#e6edff;--amber-ink:#854d0e;--amber-soft:#fff1cc;--gray-soft:#ececf0;--red-ink:#a32d2d;--red-soft:#fdeaea;--green-ink:#2f6b12;--green-soft:#e8f5dc;
--r-lg:22px;--r-md:16px;--r-sm:12px;--shadow:0 1px 2px rgba(0,0,0,.04),0 8px 24px rgba(0,0,0,.05);color-scheme:light}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%}
body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif;background:var(--paper);color:var(--ink);min-height:100vh;-webkit-font-smoothing:antialiased;line-height:1.4}
a{color:inherit;text-decoration:none}
button{font:inherit;cursor:pointer}
.ic{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.wrap{max-width:1180px;margin:0 auto;padding:0 20px}
:focus-visible{outline:3px solid rgba(29,78,216,.45);outline-offset:2px;border-radius:8px}
label{display:block;font-size:13px;font-weight:500;color:#3a3a3c;margin:0 0 6px}
input,select,textarea{width:100%;font:inherit;font-size:15px;color:var(--ink);background:#fff;border:1px solid rgba(0,0,0,.14);border-radius:var(--r-sm);padding:11px 13px;margin-bottom:16px;outline:none;transition:border-color .15s,box-shadow .15s}
input:focus,select:focus,textarea:focus{border-color:var(--blue);box-shadow:0 0 0 4px rgba(29,78,216,.14)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:999px;padding:10px 18px;font-size:14px;font-weight:600;background:var(--blue);color:#fff;transition:transform .12s,background .15s}
.btn:hover{background:#1a43bd}.btn:active{transform:scale(.98)}
.btn.block{width:100%;border-radius:var(--r-sm);padding:13px 18px;font-size:15px}
.btn.dark{background:var(--ink)}.btn.dark:hover{background:#000}
.bar{position:sticky;top:0;z-index:20;background:rgba(245,245,247,.82);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-bottom:1px solid var(--line)}
.bar .wrap{display:flex;align-items:center;justify-content:space-between;height:64px}
.who{display:flex;align-items:center;gap:12px;min-width:0}
.who img{height:36px;width:auto;flex:none}
.who .nm{font-size:15px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.who .of{font-size:12px;color:var(--quiet);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tools{display:flex;gap:8px}
.tool{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 13px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:13px;font-weight:500;color:#3a3a3c;transition:background .15s}
.tool:hover{background:#f0f0f3}
.hero{display:grid;grid-template-columns:minmax(260px,5fr) 7fr;gap:14px;margin-top:20px}
.clock{background:var(--surface);border-radius:var(--r-lg);padding:20px 22px;box-shadow:var(--shadow);display:flex;flex-direction:column;justify-content:center;gap:6px}
.clock .t{font-size:clamp(40px,6vw,56px);font-weight:600;letter-spacing:-.035em;line-height:1;font-variant-numeric:tabular-nums}
.clock .d{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;font-size:15px}
.clock .d b{font-weight:600}
.clock .d span{color:var(--quiet)}
.clock .z{font-size:12px;color:var(--faint);display:flex;align-items:center;gap:6px}
.clock .z .ic{width:14px;height:14px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.stat{border-radius:var(--r-lg);padding:18px 20px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;transition:transform .15s}
.stat:hover{transform:translateY(-2px)}
.stat .top{display:flex;align-items:center;justify-content:space-between}
.stat .lb{font-size:14px;font-weight:500}
.stat .bub{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:rgba(255,255,255,.72)}
.stat .nu{font-size:40px;font-weight:600;letter-spacing:-.03em;line-height:1;font-variant-numeric:tabular-nums}
.stat.q{background:var(--amber-soft);color:var(--amber-ink)}
.stat.o{background:var(--blue-soft);color:var(--blue-ink)}
.stat.h{background:var(--gray-soft);color:#48484a}
.navrow{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:22px 0 16px}
.seg{display:inline-flex;background:rgba(118,118,128,.14);border-radius:13px;padding:3px;max-width:100%;overflow-x:auto}
.seg a{display:inline-flex;align-items:center;gap:8px;padding:8px 15px;border-radius:10px;font-size:14px;font-weight:500;color:var(--quiet);white-space:nowrap;transition:background .15s,color .15s}
.seg a:hover{color:var(--ink)}
.seg a.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.14)}
.seg .ct{font-size:12px;font-weight:600;background:rgba(0,0,0,.07);border-radius:999px;padding:1px 8px;font-variant-numeric:tabular-nums}
.seg a.on .ct{background:var(--blue-soft);color:var(--blue-ink)}
.toolbar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px}
.search{position:relative;flex:1 1 260px;max-width:420px}
.search .ic{position:absolute;left:13px;top:50%;transform:translateY(-50%);color:var(--faint);pointer-events:none}
.search input{margin:0;padding-left:40px;border-radius:999px;background:#fff}
.pills{display:flex;gap:8px;flex-wrap:wrap}
.pill{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:#fff;border-radius:999px;padding:7px 13px;font-size:13px;font-weight:500;color:#3a3a3c;transition:background .15s,color .15s}
.pill:hover{background:#f0f0f3}
.pill .n{font-size:12px;color:var(--faint);font-variant-numeric:tabular-nums}
.pill.on{background:var(--ink);border-color:var(--ink);color:#fff}
.pill.on .n{color:rgba(255,255,255,.65)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px;padding-bottom:40px}
.card{background:var(--surface);border-radius:var(--r-md);padding:18px;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:14px;min-width:0}
.card .hd{display:flex;align-items:center;gap:11px}
.tile{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;flex:none}
.card .sv{font-size:14px;font-weight:600;flex:1;min-width:0}
.badge{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:4px 10px 4px 8px;border-radius:999px;white-space:nowrap}
.badge .ic{width:14px;height:14px}
.badge.queue{background:var(--amber-soft);color:var(--amber-ink)}
.badge.onsite{background:var(--blue-soft);color:var(--blue-ink)}
.badge.completed{background:var(--gray-soft);color:#48484a}
.card .ad{font-size:19px;font-weight:600;letter-spacing:-.015em;line-height:1.25;overflow-wrap:anywhere}
.ppl{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--quiet)}
.ppl div{display:flex;align-items:center;gap:8px;min-width:0}
.ppl span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fl{display:inline-flex;align-items:center;gap:6px;margin-top:10px;font-size:13px;font-weight:600;color:var(--blue-ink,#1D4ED8);text-decoration:none}.fl .ic{width:15px;height:15px}.fl:hover{text-decoration:underline}
.note{background:var(--paper);border-radius:var(--r-sm);padding:10px 12px;font-size:13px;color:#48484a;line-height:1.45;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}
.note.open{-webkit-line-clamp:unset;display:block}
.dts{display:flex;gap:18px;border-top:1px solid var(--line);padding-top:13px;margin-top:auto}
.dts div{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--quiet)}
.dts b{display:block;font-size:13px;font-weight:600;color:var(--ink)}
.dts .done b{color:var(--blue-ink)}
.empty{grid-column:1/-1;text-align:center;padding:56px 20px;color:var(--quiet);background:var(--surface);border-radius:var(--r-lg);box-shadow:var(--shadow)}
.empty .ic{width:30px;height:30px;color:var(--faint);margin-bottom:10px}
.empty h3{font-size:17px;font-weight:600;color:var(--ink);margin-bottom:4px}
.empty p{font-size:14px;margin-bottom:16px}
.panel{max-width:520px;margin:6px auto 40px;background:var(--surface);border-radius:var(--r-lg);padding:26px;box-shadow:var(--shadow)}
.panel h2{font-size:20px;font-weight:600;letter-spacing:-.02em;margin-bottom:4px}
.panel .sub{font-size:13px;color:var(--quiet);margin-bottom:20px}
.panel .sub b{color:var(--ink)}
.notice{display:flex;align-items:center;gap:10px;border-radius:var(--r-sm);padding:12px 14px;font-size:14px;font-weight:500;margin-bottom:16px}
.notice.ok{background:var(--green-soft);color:var(--green-ink)}
.notice.err{background:var(--red-soft);color:var(--red-ink)}
.opt{font-weight:400;color:var(--faint)}
.mapwrap{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:14px;padding-bottom:40px}
.mapcard{position:relative;border-radius:var(--r-lg);overflow:hidden;box-shadow:var(--shadow);background:#e8e8ec;min-height:560px;height:calc(100vh - 330px);max-height:760px}
#map{position:absolute;inset:0}
.leaflet-tile-pane{filter:saturate(.8) contrast(.97)}
.mapmsg{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);z-index:500;background:rgba(255,255,255,.92);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border-radius:999px;padding:8px 16px;font-size:13px;font-weight:500;box-shadow:0 2px 12px rgba(0,0,0,.14);display:flex;align-items:center;gap:8px;white-space:nowrap}
.mapmsg[hidden]{display:none}
.maplist{background:var(--surface);border-radius:var(--r-lg);box-shadow:var(--shadow);display:flex;flex-direction:column;overflow:hidden;max-height:760px;height:calc(100vh - 330px);min-height:560px}
.maplist .mh{padding:16px 18px 12px;border-bottom:1px solid var(--line)}
.maplist .mh b{font-size:16px;font-weight:600;letter-spacing:-.01em}
.maplist .mh div{font-size:13px;color:var(--quiet);margin-top:2px}
.mlist{overflow-y:auto;flex:1;padding:6px}
.mi{display:flex;gap:11px;align-items:center;width:100%;text-align:left;border:0;background:none;border-radius:var(--r-sm);padding:10px;transition:background .12s}
.mi:hover{background:var(--paper)}
.mi .tile{width:34px;height:34px;border-radius:10px}
.mi .tx{min-width:0;flex:1}
.mi .a{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mi .s{font-size:12px;color:var(--quiet)}
.mi .off{font-size:11px;font-weight:600;color:var(--amber-ink);background:var(--amber-soft);border-radius:999px;padding:3px 8px;white-space:nowrap}
.pin span{display:block;width:20px;height:20px;border-radius:50%;background:var(--c);border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)}
.leaflet-popup-content-wrapper{border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.18)}
.leaflet-popup-content{margin:12px 14px;font-family:inherit}
.pp b{display:block;font-size:15px;font-weight:600;margin-bottom:2px}
.pp span{display:block;font-size:12px;color:var(--quiet)}
.login{min-height:100vh;display:grid;place-items:center;padding:20px}
.login .panel{margin:0;max-width:390px;width:100%;text-align:center;padding:32px 28px}
.login .panel form{text-align:left}
.login img{width:92px;height:auto;margin-bottom:14px}
.login h1{font-size:21px;font-weight:600;letter-spacing:-.02em;margin-bottom:4px}
.login .sub{margin-bottom:22px}
@media (max-width:860px){
 .hero{grid-template-columns:1fr}
 .mapwrap{grid-template-columns:1fr}
 .mapcard{height:62vh;min-height:360px}
 .maplist{height:auto;max-height:340px;min-height:0}
}
@media (max-width:520px){
 .wrap{padding:0 14px}
 .stats{gap:8px}
 .stat{padding:13px 13px}
 .stat .nu{font-size:30px}
 .stat .lb{font-size:12px}
 .stat .bub{display:none}
 .seg{width:100%}
 .seg a{flex:1;justify-content:center;padding:8px 4px;gap:4px;font-size:12.5px}
 .seg a .ic{display:none}
 .seg .ct{padding:1px 6px}
 .navrow .btn{width:100%}
 .tool span{display:none}
 .tool{padding:0 11px}
 .grid{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;
