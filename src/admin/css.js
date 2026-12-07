export const ADMIN_CSS = `
.panel.wide{max-width:1040px}
.acts{display:flex;gap:8px;flex-wrap:wrap}
.btn.ghost{background:#fff;color:var(--ink);border:1px solid var(--line)}.btn.ghost:hover{background:#f0f0f3}
.btn.sm{padding:6px 13px;font-size:13px}
.btn.danger{background:var(--red-ink)}.btn.danger:hover{background:#7f2222}
.atabs{display:flex;gap:6px;margin-bottom:18px;flex-wrap:wrap}
.atabs a{padding:8px 16px;border-radius:999px;font-size:14px;font-weight:600;background:#fff;border:1px solid var(--line);color:#3a3a3c}
.atabs a.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.tblwrap{overflow-x:auto;margin:0 -6px}
table.tbl{width:100%;border-collapse:collapse;font-size:14px}
.tbl th{text-align:left;font-size:12px;font-weight:600;color:var(--quiet);padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
.tbl td{padding:11px 10px;border-bottom:1px solid var(--line);vertical-align:top}
.tbl tr:last-child td{border-bottom:0}
.chip{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--gray-soft);color:#3a3a3c;white-space:nowrap}
.chip.ok{background:var(--green-soft);color:var(--green-ink)}.chip.warn{background:var(--amber-soft);color:var(--amber-ink)}
.chip.off{background:var(--red-soft);color:var(--red-ink)}.chip.blue{background:var(--blue-soft);color:var(--blue-ink)}
.pw{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:24px;letter-spacing:.06em;background:var(--gray-soft);border-radius:var(--r-sm);padding:16px;text-align:center;user-select:all;margin:14px 0;word-break:break-all}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}
.muted{color:var(--quiet);font-size:13px}
.msg{border-top:1px solid var(--line);padding:14px 0}
.msg:first-of-type{border-top:0}
.chk{display:flex;gap:8px;align-items:center;margin:14px 0;font-size:14px}
.chk input{width:auto;margin:0}
details.newu summary{cursor:pointer;font-weight:600;font-size:15px}
details.newu[open] summary{margin-bottom:14px}
.searchrow{display:flex;gap:8px;margin:0 0 16px}.searchrow input{margin:0;flex:1}
.inl{display:inline}
@media(max-width:620px){.grid2{grid-template-columns:1fr}.acts{width:100%}.acts .btn{flex:1}}
`;
