// Builds the standalone page recorded as the hosted MCP demo video. Every response it shows comes from
// runDemoCalls() (real calls to the hosted server); this file only lays them out, scene by scene.
// The scenes and their timings follow the owner-approved script (≈90 s, 1280 × 720, no audio).
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lines = (text, cls = '') => text.split('\n').map((l, i) => `<div class="ln ${cls}" style="--i:${i}"><span class="no">${i + 1}</span><span>${esc(l) || '&nbsp;'}</span></div>`).join('');
const prompt = text => `<div class="prompt"><span class="who">User</span><pre>${esc(text)}</pre></div>`;
const callBox = (name, summary) => `<div class="call"><span class="arrow">tools/call</span> <b>${esc(name)}</b><code>${esc(summary)}</code></div>`;
const docSummary = set => `{ set: { name: "${set.name}", artifacts: [${set.artifacts.map(a => `${a.path} · ${a.content.split('\n').length} lines`).join(', ')}] } }`;

// Tiny Markdown view: headings, list items and paragraphs, enough to read the exported report.
function markdown(md) {
  return md.split('\n').map(l => {
    if (l.startsWith('### ')) return `<h4>${esc(l.slice(4))}</h4>`;
    if (l.startsWith('## ')) return `<h3>${esc(l.slice(3))}</h3>`;
    if (l.startsWith('# ')) return `<h2>${esc(l.slice(2))}</h2>`;
    if (l.startsWith('- ')) return `<li>${esc(l.slice(2)).replace(/`([^`]+)`/g, '<code>$1</code>')}</li>`;
    return l.trim() ? `<p>${esc(l).replace(/`([^`]+)`/g, '<code>$1</code>')}</p>` : '';
  }).join('');
}

export function buildDemoPage(data) {
  const [analyze, exportScene, draft, refine, compare] = data.scenes;
  const scenes = [];
  const scene = (seconds, caption, body) => scenes.push({ seconds, caption, body });

  scene(4, '', `<div class="title"><h1>SpecTorque hosted MCP server</h1><p class="host">mcp.spectorque.dev</p><p>7 read-only tools · no account</p><p class="small">Every response in this video is a real call to ${esc(data.endpoint)} (server ${esc(data.server.name)} ${esc(data.server.version)}), captured ${esc(data.capturedAt.slice(0, 10))}.</p></div>`);

  scene(6, 'Connect: initialize, then tools/list. All seven tools are annotated read-only.',
    callBox('initialize + tools/list', `server ${data.server.name} ${data.server.version}`) +
    `<div class="tools">${data.tools.map((t, i) => `<div class="tool reveal" style="--i:${i}"><b>${esc(t.name)}</b><span>${esc(t.title)}</span>${t.readOnly ? '<em>read-only</em>' : ''}</div>`).join('')}</div>`);

  const a = analyze.calls[0];
  const findings = a.structured.result.findings;
  scene(12, 'Case 1 · Analyze: each finding cites its source line. Nothing is edited.',
    prompt(analyze.case.prompt.split('\n\n')[0]) + callBox(a.name, docSummary(a.args.set)) +
    `<div class="split"><div class="source">${lines(a.args.set.artifacts[0].content)}</div><div class="findings">${findings.map((f, i) => `<div class="finding reveal" style="--i:${i * 3 + 2}" data-line="${f.evidence[0]?.line}"><span class="line">line ${f.evidence[0]?.line}</span>${esc(f.message)}</div>`).join('')}</div></div>`);

  const e = exportScene.calls[0];
  scene(8, 'Case 2 · Export: the same review as a Markdown report. Nothing is written or stored.',
    prompt(exportScene.case.prompt.split('\n\n')[0]) + callBox(e.name, docSummary(e.args.set)) + `<div class="report scroll">${markdown(e.structured.result)}</div>`);

  const d = draft.calls[0];
  const docs = d.structured.result;
  scene(12, 'Case 3 · Draft: spec, plan and tasks. Decisions the user did not state stay open questions.',
    prompt(draft.case.prompt) + callBox(d.name, `{ name: "${d.args.name}", behavior: ["${d.args.behavior[0]}"], language: "en" }`) +
    `<div class="docs">${docs.map((doc, i) => `<div class="doc reveal" style="--i:${i * 2}"><div class="path">${esc(doc.path)}</div><div class="body">${lines(doc.content.split('\n').slice(0, 26).join('\n'), 'mark')}</div></div>`).join('')}</div>`);

  const [ctx, prop] = refine.calls;
  const p = prop.structured.result;
  scene(14, 'Case 4 · Refine: before and after for FR-001, keeping the ID and MUST. Preview only, nothing applied.',
    prompt(refine.case.prompt.split(':\n\n')[0]) +
    callBox(ctx.name, `{ line: ${ctx.args.line} } → original: "${ctx.structured.result.original}"`) +
    `<div class="reveal" style="--i:3">${callBox(prop.name, `{ path: "${p.path}", line: ${p.line}, replacement, reason }`)}</div>` +
    `<div class="diff reveal" style="--i:5"><div class="del">− ${esc(p.original)}</div><div class="add">+ ${esc(p.replacement)}</div><p class="reason">${esc(p.reason)}</p><p class="meta">proposal ${esc(p.id.slice(0, 12))}… · base ${esc(p.baseHash.slice(0, 12))}… · line ${p.line} · not applied</p></div>`);

  const v = compare.calls[0];
  const r = v.structured.result;
  scene(12, 'Case 5 · Compare: FR-001 and FR-002 changed. The tool lists changes; it does not judge them.',
    prompt(compare.case.prompt.split('\n\n')[0]) + callBox(v.name, '{ base: { before · specs/booking/spec.md }, head: { after · specs/booking/spec.md } }') +
    `<div class="defs">${r.definitions.map((x, i) => `<div class="def reveal" style="--i:${i * 3 + 1}"><b>${esc(x.id)}</b> <em>${esc(x.kind)}</em> · line ${x.head.line}<div class="del">− ${esc(x.base.text.join(' '))}</div><div class="add">+ ${esc(x.head.text.join(' '))}</div></div>`).join('')}</div>` +
    `<p class="meta reveal" style="--i:7">Findings no longer reported: ${r.findings.removed.map(f => esc(f.message)).join(' · ')}</p>`);

  const reasons = ['No write tools: all seven tools are read-only, so nothing is committed.', 'No file system access: the hosted server reads only the text sent in each call.', 'Not a specification task: SpecTorque does not book rooms.'];
  scene(12, 'Out of scope: no tool is called for these requests.',
    `<div class="negatives">${data.negative.map((n, i) => `<div class="neg reveal" style="--i:${i * 3}">${prompt(n.prompt)}<div class="nocall">No tool call</div><p>${esc(reasons[i])}</p></div>`).join('')}</div>`);

  scene(6, '', `<div class="title"><h2>Limits</h2><p>32 KB per request · stateless · nothing stored · 10 requests per 10 s per IP</p><p>Privacy and terms at the address below</p><p class="host">jayanez.github.io/spec-torque/connect/</p></div>`);

  const total = scenes.reduce((s, x) => s + x.seconds, 0);
  return { total, html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SpecTorque hosted MCP demo</title><style>
*{box-sizing:border-box}body{margin:0;width:1280px;height:720px;overflow:hidden;background:#0f172a;color:#e2e8f0;font:16px/1.4 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
.scene{position:absolute;inset:0;padding:28px 40px 84px;display:none;flex-direction:column;gap:12px}.scene.on{display:flex}
.caption{position:absolute;left:0;right:0;bottom:0;height:64px;display:flex;align-items:center;justify-content:center;background:#020617;color:#f8fafc;font-size:20px;font-weight:600;padding:0 40px;text-align:center}
.progress{position:absolute;left:0;bottom:64px;height:4px;background:#38bdf8;width:0}
.title{margin:auto;text-align:center}.title h1{font-size:52px;margin:0 0 12px}.title h2{font-size:40px;margin:0 0 16px}.title p{font-size:24px;margin:8px 0;color:#cbd5e1}.title .host{color:#38bdf8;font-family:ui-monospace,Menlo,monospace;font-size:28px}.title .small{font-size:16px;color:#94a3b8;margin-top:28px}
.prompt{display:flex;gap:12px;align-items:flex-start;background:#1e293b;border-radius:10px;padding:10px 14px}.who{background:#6366f1;color:#fff;border-radius:6px;padding:2px 8px;font-size:13px;font-weight:700}.prompt pre{margin:0;white-space:pre-wrap;font:inherit;font-size:17px}
.call{font-family:ui-monospace,Menlo,monospace;font-size:14px;background:#082f49;border-left:4px solid #38bdf8;padding:8px 12px;border-radius:6px}.call .arrow{color:#7dd3fc}.call b{color:#fde68a;margin-right:10px}.call code{color:#cbd5e1}
.split{display:grid;grid-template-columns:1.1fr 1fr;gap:16px;flex:1;min-height:0}
.source,.doc .body{font-family:ui-monospace,Menlo,monospace;font-size:15px;background:#020617;border-radius:8px;padding:10px;overflow:hidden}
.ln{display:flex;gap:12px;white-space:pre;overflow:hidden}.ln .no{color:#475569;width:22px;text-align:right}.ln.hl{background:#713f12}
.finding{background:#1e293b;border-left:4px solid #f59e0b;border-radius:6px;padding:10px 12px;margin-bottom:10px;font-size:18px}.finding .line{display:inline-block;background:#f59e0b;color:#111;border-radius:4px;padding:0 6px;margin-right:10px;font-weight:700;font-size:14px}
.report{flex:1;min-height:0;overflow:hidden;background:#f8fafc;color:#0f172a;border-radius:8px;padding:8px 24px;font-size:14px}.report h2{font-size:22px;margin:8px 0}.report h3{font-size:18px;margin:10px 0 4px}.report h4{font-size:15px;margin:8px 0 2px}.report p,.report li{margin:3px 0}.report code{font-size:12px}
.report .inner{animation:scroll 6.5s linear 1s forwards}@keyframes scroll{to{transform:translateY(-55%)}}
.docs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;flex:1;min-height:0}.doc{display:flex;flex-direction:column;min-height:0}.doc .path{font-family:ui-monospace,Menlo,monospace;color:#7dd3fc;font-size:13px;margin-bottom:4px}.doc .body{flex:1;font-size:11.5px}.doc .ln.mark span:last-child{overflow:hidden;text-overflow:ellipsis}
.nc{background:#713f12;color:#fde68a}
.diff,.def{background:#020617;border-radius:8px;padding:14px 16px;font-family:ui-monospace,Menlo,monospace;font-size:16px}.del{color:#fca5a5;background:#450a0a;padding:4px 8px;border-radius:4px;margin:4px 0}.add{color:#86efac;background:#052e16;padding:4px 8px;border-radius:4px;margin:4px 0}.reason{font-family:inherit;color:#e2e8f0;margin:10px 0 4px}.meta{color:#94a3b8;font-size:14px;margin:4px 0}
.defs{display:flex;flex-direction:column;gap:12px}.def em{color:#fde68a}
.negatives{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;flex:1;align-items:start}.neg{background:#1e293b;border-radius:10px;padding:14px}.neg .prompt{background:#0f172a}.nocall{margin:12px 0 6px;color:#fca5a5;font-weight:700;font-family:ui-monospace,Menlo,monospace}.neg p{margin:0;font-size:17px}
.reveal{opacity:0;animation:in .5s ease forwards;animation-delay:calc(var(--i) * .45s + .6s)}@keyframes in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.tools{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}.tool{background:#1e293b;border-radius:8px;padding:12px 14px;display:flex;gap:12px;align-items:center;font-size:17px}.tool b{font-family:ui-monospace,Menlo,monospace;color:#fde68a;min-width:190px}.tool em{margin-left:auto;background:#14532d;color:#86efac;border-radius:4px;padding:1px 8px;font-style:normal;font-size:13px}
</style></head><body>
${scenes.map((s, i) => `<section class="scene" data-seconds="${s.seconds}" data-caption="${esc(s.caption)}">${s.body}</section>`).join('\n')}
<div class="progress"></div><div class="caption"></div>
<script>
const scenes=[...document.querySelectorAll('.scene')];const cap=document.querySelector('.caption');const bar=document.querySelector('.progress');
document.querySelectorAll('.report').forEach(r=>{r.innerHTML='<div class="inner">'+r.innerHTML+'</div>'});
document.querySelectorAll('.doc .ln span:last-child').forEach(s=>{if(s.textContent.includes('NEEDS CLARIFICATION'))s.classList.add('nc')});
function show(i){if(i>=scenes.length){window.demoDone=true;return}scenes.forEach(s=>s.classList.remove('on'));
const s=scenes[i];s.classList.add('on');cap.textContent=s.dataset.caption;cap.style.display=s.dataset.caption?'flex':'none';
s.querySelectorAll('.finding').forEach((f,k)=>setTimeout(()=>{s.querySelectorAll('.source .ln').forEach(l=>l.classList.remove('hl'));const l=s.querySelectorAll('.source .ln')[f.dataset.line-1];if(l)l.classList.add('hl')},(k*3*450)+900));
bar.style.transition='none';bar.style.width='0';requestAnimationFrame(()=>requestAnimationFrame(()=>{bar.style.transition='width '+s.dataset.seconds+'s linear';bar.style.width='100%'}));
setTimeout(()=>show(i+1),s.dataset.seconds*1000)}
window.startDemo=()=>show(0);
</script></body></html>` };
}
