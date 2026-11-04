"use client";
import { useEffect, useRef, useState } from "react";
import JSZip from "jszip";

type Part = { type: string; [k: string]: any };
type Msg = { role: "user" | "assistant"; content: string; parts?: Part[]; reasoning?: string; attach?: string[] };
type Convo = { id: string; title: string; mode: "chat" | "creator"; msgs: Msg[]; files?: Record<string, string>; updated: number };

const uid = () => Math.random().toString(36).slice(2, 10);
const LS = "infin_convos";
const PYODIDE = `<!doctype html><html><body style="margin:0;font:13px ui-monospace,monospace;background:#0f0f12;color:#e6e6e6"><pre id=o style="padding:10px;white-space:pre-wrap">Loading Python (Pyodide)…\n</pre>
<script src="https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.js"></script><script>
const o=document.getElementById('o');const w=t=>{o.textContent+=t};
(async()=>{try{const py=await loadPyodide({stdout:t=>w(t+"\\n"),stderr:t=>w("! "+t+"\\n")});o.textContent="";
const code=decodeURIComponent(escape(atob("__CODE__")));await py.loadPackagesFromImports(code);const r=await py.runPythonAsync(code);if(r!==undefined)w(String(r)+"\\n");w("\\n[done]")}catch(e){w("\\nError: "+e.message)}})();
</script></body></html>`;

function bundle(files: Record<string, string>) {
  let html = files["index.html"] || "<!doctype html><html><body></body></html>";
  html = html.replace(/<link[^>]+href=["']\.?\/?([^"':]+\.css)["'][^>]*>/g, (m, p) => (files[p] != null ? `<style>${files[p]}</style>` : m));
  html = html.replace(/<script([^>]*)src=["']\.?\/?([^"':]+\.m?js)["']([^>]*)><\/script>/g, (m, a, p, b) => (files[p] != null ? `<script${a}${b}>${files[p].replace(/<\/script>/g, "<\\/script>")}</script>` : m));
  return html;
}
function webDoc(lang: string, code: string) {
  if (lang === "html") return code;
  if (lang === "jsx" || lang === "react") return `<!doctype html><html><body><div id=root></div><script src="https://unpkg.com/react@18/umd/react.development.js"></script><script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script><script src="https://unpkg.com/@babel/standalone/babel.min.js"></script><script type="text/babel" data-presets="react">${code}\n;try{if(typeof App!=='undefined')ReactDOM.createRoot(document.getElementById('root')).render(<App/>)}catch(e){document.body.append(e.message)}</script></body></html>`;
  return `<!doctype html><html><body style="font:13px ui-monospace,monospace"><pre id=o></pre><script>const o=document.getElementById('o');const L=console.log;console.log=(...a)=>{o.textContent+=a.map(x=>typeof x==='object'?JSON.stringify(x):x).join(' ')+'\\n';L(...a)};window.onerror=e=>{o.textContent+='Error: '+e+'\\n'};</script><script>${code}</script></body></html>`;
}
const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));
function parseFiles(text: string) {
  const out: Record<string, string> = {}; const re = /```file:([^\n`]+)\n([\s\S]*?)```/g; let m;
  while ((m = re.exec(text))) out[m[1].trim()] = m[2];
  return out;
}
function Blocks({ text, onRun }: { text: string; onRun: (lang: string, code: string) => void }) {
  const segs = text.split(/(```[^\n]*\n[\s\S]*?```)/g);
  return <>{segs.map((s, i) => { const m = s.match(/^```([^\n]*)\n([\s\S]*?)```$/);
    if (!m) return <span key={i}>{s}</span>;
    const lang = m[1].trim().toLowerCase(); const runnable = /^(python|py|html|js|javascript|jsx|react)$/.test(lang);
    return <div key={i}><pre>{m[2]}</pre><div className="cb"><span className="muted">{lang}</span>
      {runnable && <button onClick={() => onRun(lang, m[2])}>Run in Lab</button>}
      <button onClick={() => navigator.clipboard.writeText(m[2])}>Copy</button></div></div>; })}</>;
}

export default function Page() {
  const [info, setInfo] = useState<any>(null);
  const [convos, setConvos] = useState<Convo[]>([]);
  const [cur, setCur] = useState<Convo | null>(null);
  const [input, setInput] = useState(""); const [att, setAtt] = useState<{ name: string; part: Part }[]>([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [tab, setTab] = useState<"python" | "web" | "creator">("python");
  const [code, setCode] = useState("print('Hello from the Infin Lab')\nimport math\nprint(math.pi)");
  const [webLang, setWebLang] = useState("html"); const [doc, setDoc] = useState("");
  const [sel, setSel] = useState("index.html"); const [modal, setModal] = useState(false);
  const [email, setEmail] = useState(""); const [otp, setOtp] = useState(""); const [sent, setSent] = useState(false);
  const tsRef = useRef<HTMLDivElement>(null); const [tsToken, setTsToken] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const refresh = async () => { const r = await fetch("/api/quota"); const j = await r.json(); setInfo(j); return j; };
  useEffect(() => { refresh(); const l = JSON.parse(localStorage.getItem(LS) || "[]"); setConvos(l); setCur(l[0] || newConvo("chat")); }, []);
  useEffect(() => { endRef.current?.scrollIntoView(); }, [cur?.msgs.length, busy]);
  useEffect(() => {
    if (info?.session || !info?.auth?.turnstileSiteKey) return;
    const s = document.createElement("script"); s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true;
    s.onload = () => (window as any).turnstile.render(tsRef.current, { sitekey: info.auth.turnstileSiteKey, callback: setTsToken, theme: "dark" });
    document.body.appendChild(s);
  }, [info?.auth?.turnstileSiteKey, info?.session]);
  useEffect(() => { // sync server convos for signed-in users
    if (info?.session?.kind !== "user") return;
    fetch("/api/convos").then(r => r.json()).then(async (list: any[]) => {
      if (!Array.isArray(list)) return; const local = JSON.parse(localStorage.getItem(LS) || "[]") as Convo[];
      const have = new Set(local.map(c => c.id)); const add: Convo[] = [];
      for (const x of list.slice(0, 30)) if (!have.has(x.id)) { const c = await (await fetch("/api/convos?id=" + x.id)).json(); if (c) add.push(c); }
      if (add.length) { const all = [...local, ...add].sort((a, b) => b.updated - a.updated); setConvos(all); localStorage.setItem(LS, JSON.stringify(all.slice(0, 100))); }
    });
  }, [info?.session?.kind]);

  function newConvo(mode: "chat" | "creator"): Convo { return { id: uid(), title: mode === "creator" ? "New creation" : "New chat", mode, msgs: [], files: {}, updated: Date.now() }; }
  function save(c: Convo) {
    setCur(c); setConvos(prev => { const all = [c, ...prev.filter(x => x.id !== c.id)]; try { localStorage.setItem(LS, JSON.stringify(all.slice(0, 100))); } catch {} return all; });
    if (info?.session?.kind === "user" && c.msgs.length) fetch("/api/convos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...c, msgs: c.msgs.map(m => ({ ...m, parts: undefined })) }) });
  }
  async function ensureSession() {
    if (info?.session) return true;
    const r = await fetch("/api/auth/anon", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: tsToken }) });
    if (!r.ok) { setErr((await r.json()).error || "Could not start session"); (window as any).turnstile?.reset(); return false; }
    await refresh(); return true;
  }
  async function onFiles(fl: FileList | null) {
    if (!fl) return;
    for (const f of Array.from(fl)) {
      if (f.size > 3_000_000) { setErr(f.name + " is over 3 MB"); continue; }
      const dataUrl: string = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(f); });
      let part: Part;
      if (f.type.startsWith("image/")) part = { type: "image_url", image_url: { url: dataUrl } };
      else if (f.type.startsWith("text/") || /\.(txt|md|csv|json|py|js|ts|tsx|html|css)$/i.test(f.name)) part = { type: "text", text: `File ${f.name}:\n` + (await f.text()) };
      else if (f.type.startsWith("audio/")) part = { type: "input_audio", input_audio: { data: dataUrl.split(",")[1], format: (f.name.split(".").pop() || "mp3").toLowerCase() } };
      else if (f.type.startsWith("video/")) part = { type: "video_url", video_url: { url: dataUrl } };
      else part = { type: "file", file: { filename: f.name, file_data: dataUrl } };
      setAtt(a => [...a, { name: f.name, part }]);
    }
  }
  async function send() {
    if (!cur || (!input.trim() && !att.length) || busy) return; setErr("");
    if (!(await ensureSession())) return;
    const parts: Part[] = [{ type: "text", text: input || "(see attachment)" }, ...att.map(a => a.part)];
    const um: Msg = { role: "user", content: input, parts: att.length ? parts : undefined, attach: att.map(a => a.name) };
    let c: Convo = { ...cur, msgs: [...cur.msgs, um], title: cur.msgs.length ? cur.title : (input || att[0]?.name || "Chat").slice(0, 48), updated: Date.now() };
    save(c); setInput(""); setAtt([]); setBusy(true);
    const api = c.msgs.map(m => ({ role: m.role, content: m.parts || m.content }));
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: api, mode: c.mode }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); setErr(j.error || "Error " + r.status); setBusy(false); refresh(); return; }
      const rd = r.body!.getReader(); const dec = new TextDecoder(); let buf = "", text = "", reas = "";
      const am: Msg = { role: "assistant", content: "" };
      while (true) {
        const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() || "";
        for (const l of lines) { if (!l.startsWith("data: ") || l.includes("[DONE]")) continue;
          try { const j = JSON.parse(l.slice(6)); if (j.error) setErr(j.error.message || "Stream error");
            const d = j.choices?.[0]?.delta || {}; if (d.content) text += d.content; if (d.reasoning) reas += d.reasoning; } catch {} }
        am.content = text; am.reasoning = reas; setCur({ ...c, msgs: [...c.msgs, { ...am }] });
      }
      c = { ...c, msgs: [...c.msgs, { ...am }], updated: Date.now() };
      if (c.mode === "creator") { const nf = parseFiles(text); if (Object.keys(nf).length) { c.files = { ...(c.files || {}), ...nf }; setTab("creator"); setDoc(bundle(c.files)); if (!c.files[sel]) setSel(Object.keys(c.files)[0]); } }
      save(c);
    } catch (e: any) { setErr(e.message); }
    setBusy(false); refresh();
  }
  function runLab(lang: string, src: string) {
    if (lang === "python" || lang === "py") { setTab("python"); setCode(src); setDoc(PYODIDE.replace("__CODE__", b64(src))); }
    else { setTab("web"); setWebLang(lang === "javascript" ? "js" : lang); setCode(src); setDoc(webDoc(lang, src)); }
  }
  function run() {
    if (tab === "python") setDoc(PYODIDE.replace("__CODE__", b64(code)));
    else if (tab === "web") setDoc(webDoc(webLang, code));
    else if (cur?.files) setDoc(bundle(cur.files));
  }
  async function zip() { if (!cur?.files) return; const z = new JSZip(); for (const [p, s] of Object.entries(cur.files)) z.file(p, s);
    const b = await z.generateAsync({ type: "blob" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = (cur.title || "infin-project").replace(/\W+/g, "-") + ".zip"; a.click(); }
  async function sendCode() { setErr(""); const r = await fetch("/api/auth/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, token: tsToken }) }); const j = await r.json(); if (!r.ok) setErr(j.error); else setSent(true); }
  async function verify() { const r = await fetch("/api/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code: otp }) }); const j = await r.json(); if (!r.ok) setErr(j.error); else { setModal(false); refresh(); } }

  const q = info?.quota; const files = cur?.files || {};
  return <div className="app">
    <div className="top"><img src="/logo.png" alt="Ymir Labs" /><span className="brand">Infin</span><span className="muted">by Ymir Labs · Crouton Alpha</span><span className="sp" />
      {q ? <span className="pill" title="Resets 00:00 UTC (1:00 AM WAT)">You: {q.userLeft}/{q.userCap} left · Shared: {q.globalLeft}/{q.globalCap}</span> : <span className="pill">Trial: {3} free messages</span>}
      {info?.session?.kind === "user" ? <><span className="muted">{info.session.email}</span><button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); location.reload(); }}>Sign out</button></>
        : <button className="pri" onClick={() => setModal(true)}>Sign in</button>}
    </div>
    <div className="side">
      <button className="pri" onClick={() => setCur(newConvo("chat"))}>+ New chat</button>
      <button onClick={() => { const c = newConvo("creator"); setCur(c); setTab("creator"); setDoc(""); }}>✦ New Creator project</button>
      <div className="muted" style={{ marginTop: 8 }}>Saved {info?.session?.kind === "user" ? "(synced)" : "(this browser)"}</div>
      {convos.map(c => <div key={c.id} className={"c" + (c.id === cur?.id ? " on" : "")} onClick={() => { setCur(c); if (c.mode === "creator") { setTab("creator"); setDoc(bundle(c.files || {})); } }}>{c.mode === "creator" ? "✦ " : ""}{c.title}</div>)}
    </div>
    <div className="chat">
      <div className="msgs">
        {!cur?.msgs.length && <div className="muted" style={{ fontSize: 14, lineHeight: 1.6 }}>
          <b style={{ color: "#ece8df", fontSize: 18 }}>{cur?.mode === "creator" ? "Creator mode" : "Chat with Crouton Alpha"}</b><br />
          {cur?.mode === "creator" ? "Describe a tool, game, dashboard or mini-app. Infin writes every file, shows it live in the Lab preview, and you can keep iterating by chat, edit files by hand, or download a zip." : "1M-token context. Attach images, PDFs, audio or text. Code blocks get a “Run in Lab” button (Python runs via Pyodide, HTML/JS/React in a sandboxed iframe, all in your browser)."}
        </div>}
        {cur?.msgs.map((m, i) => <div key={i} className={"m " + m.role}>
          {m.reasoning && <details><summary className="muted">Reasoning</summary><div className="think">{m.reasoning}</div></details>}
          {m.attach?.length ? <div className="muted">📎 {m.attach.join(", ")}</div> : null}
          {m.role === "assistant" ? <Blocks text={m.content} onRun={runLab} /> : m.content}
        </div>)}
        {busy && <div className="muted">Thinking…</div>}<div ref={endRef} />
      </div>
      <div className="comp">
        {err && <div className="err">{err}</div>}
        {att.length > 0 && <div className="row">{att.map((a, i) => <span key={i} className="att">{a.name} <a href="#" onClick={e => { e.preventDefault(); setAtt(att.filter((_, j) => j !== i)); }}>×</a></span>)}</div>}
        <textarea value={input} onChange={e => setInput(e.target.value)} placeholder={cur?.mode === "creator" ? "e.g. Build a Pomodoro timer with a focus/break toggle and confetti" : "Message Crouton Alpha…"} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <div className="row"><label><button onClick={() => document.getElementById("fi")?.click()}>Attach</button></label><input id="fi" type="file" multiple hidden onChange={e => { onFiles(e.target.files); e.target.value = ""; }} />
          {!info?.session && info?.auth?.turnstileSiteKey && <div ref={tsRef} />}<span className="sp" /><span className="muted">{cur?.mode === "creator" ? "Creator mode" : "Chat"}</span><button className="pri" disabled={busy} onClick={send}>Send</button></div>
      </div>
    </div>
    <div className="lab">
      <div className="tabs"><b style={{ marginRight: 6 }}>Lab</b>
        <button className={tab === "python" ? "on" : ""} onClick={() => setTab("python")}>Python</button>
        <button className={tab === "web" ? "on" : ""} onClick={() => setTab("web")}>Web</button>
        <button className={tab === "creator" ? "on" : ""} onClick={() => { setTab("creator"); setDoc(bundle(files)); }}>Creator</button>
        {tab === "web" && <select value={webLang} onChange={e => setWebLang(e.target.value)}><option value="html">HTML</option><option value="js">JS</option><option value="jsx">React</option></select>}
        <span className="sp" /><button className="pri" onClick={run}>▶ Run</button>{tab === "creator" && <button onClick={zip} disabled={!Object.keys(files).length}>Download zip</button>}
      </div>
      {tab === "creator" ? <>
        <div className="files">{Object.keys(files).length ? Object.keys(files).map(f => <button key={f} className={f === sel ? "on" : ""} onClick={() => setSel(f)}>{f}</button>) : <span className="muted">No files yet. Start a Creator project and describe what to build.</span>}</div>
        {files[sel] != null && <textarea className="ed" value={files[sel]} onChange={e => cur && save({ ...cur, files: { ...files, [sel]: e.target.value } })} />}
      </> : <textarea className="ed" value={code} onChange={e => setCode(e.target.value)} spellCheck={false} />}
      <iframe sandbox="allow-scripts allow-modals allow-forms allow-pointer-lock" srcDoc={doc} title="Lab preview" />
    </div>
    {modal && <div className="modal" onClick={() => setModal(false)}><div className="box" onClick={e => e.stopPropagation()}>
      <b>Sign in to Infin</b><span className="muted">Signed-in users get {info?.quota?.kind === "user" ? info.quota.userCap : 10} messages a day and synced conversations.</span>
      {info?.auth?.google ? <button onClick={() => (location.href = "/api/auth/google")}>Continue with Google</button> : <span className="muted">Google sign-in: coming soon</span>}
      {info?.auth?.email ? (!sent ? <><input placeholder="you@email.com" value={email} onChange={e => setEmail(e.target.value)} /><button className="pri" onClick={sendCode}>Email me a code</button></>
        : <><input placeholder="6-digit code" value={otp} onChange={e => setOtp(e.target.value)} /><button className="pri" onClick={verify}>Verify</button></>) : <span className="muted">Email sign-in: coming soon</span>}
      {err && <div className="err">{err}</div>}
    </div></div>}
  </div>;
}
