// Single-page live view of conversations: shows each AI answer with its confidence score and handoffs.
export const dashboardHtml = (business) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${business} · WhatsApp AI assistant</title>
<style>
  :root{--bg:#0b141a;--panel:#111b21;--line:#222d34;--text:#e9edef;--muted:#8696a0;--green:#25d366;--amber:#f5b942;--red:#f15c6d}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
  header{padding:18px 24px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center}
  h1{font-size:18px;margin:0}h1 span{color:var(--green)}.sub{color:var(--muted);font-size:12px}
  main{display:grid;grid-template-columns:260px 1fr;min-height:calc(100vh - 66px)}
  aside{border-right:1px solid var(--line);padding:12px}aside h2,section h2{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:6px 8px 10px}
  .conv{padding:10px;border-radius:8px;background:var(--panel);margin-bottom:8px}.conv b{display:block}
  .pill{display:inline-block;font-size:11px;padding:1px 8px;border-radius:99px;margin-top:4px}
  .bot{background:#123d2a;color:var(--green)}.human{background:#4a2a10;color:var(--amber)}
  section{padding:12px 20px;overflow:auto}
  .ev{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:10px}
  .ev .meta{color:var(--muted);font-size:12px;margin-bottom:4px}.q{color:var(--muted)}.a{margin-top:6px;white-space:pre-wrap}
  .bar{height:6px;background:#222d34;border-radius:9px;margin-top:8px;overflow:hidden}.bar i{display:block;height:100%}
  .tag{font-size:11px;color:var(--muted);margin-top:6px}
  .owner{border-color:#4a2a10}.owner .a{color:var(--amber)}
</style></head><body>
<header><div><h1><span>●</span> ${business} · WhatsApp AI assistant</h1><div class="sub">RAG over business docs · confidence-based human handoff · live</div></div><div class="sub" id="clock"></div></header>
<main><aside><h2>Conversations</h2><div id="convs"></div></aside><section><h2>Live activity</h2><div id="events"></div></section></main>
<script>
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const color=c=>c>=0.75?"var(--green)":c>=0.5?"var(--amber)":"var(--red)";
async function tick(){
  const r=await fetch("/api/events");const d=await r.json();
  document.getElementById("convs").innerHTML=d.conversations.map(c=>'<div class="conv"><b>'+esc(c.name)+'</b><span class="sub">+'+esc(c.waId)+'</span><br><span class="pill '+c.mode+'">'+(c.mode==="bot"?"🤖 AI handling":"🙋 Human handling")+'</span></div>').join("")||'<div class="sub">No chats yet. Message the test number.</div>';
  document.getElementById("events").innerHTML=d.events.filter(e=>e.dir==="ai"||e.dir==="owner").map(e=>{
    if(e.dir==="owner")return '<div class="ev owner"><div class="meta">'+new Date(e.at).toLocaleTimeString()+' · alert to owner</div><div class="a">'+esc(e.text)+'</div></div>';
    const pct=Math.round((e.confidence||0)*100);
    return '<div class="ev"><div class="meta">'+new Date(e.at).toLocaleTimeString()+' · +'+esc(e.from)+' · '+esc(e.intent||"")+' · '+(e.ms||0)+' ms</div><div class="q">“'+esc(e.question)+'”</div><div class="a">'+(e.answer?esc(e.answer):"<i>(no answer)</i>")+'</div><div class="bar"><i style="width:'+pct+'%;background:'+color(e.confidence||0)+'"></i></div><div class="tag">Confidence '+pct+'% '+(e.needsHuman||pct<60?"→ handed to a person":"→ answered by AI")+(e.sources&&e.sources.length?" · sources: "+esc(e.sources.join(", ")):"")+(e.error?" · error: "+esc(e.error):"")+'</div></div>';
  }).join("")||'<div class="sub">Waiting for messages…</div>';
  document.getElementById("clock").textContent=new Date().toLocaleTimeString();
}
tick();setInterval(tick,2000);
</script></body></html>`;
