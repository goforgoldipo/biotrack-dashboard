import React, { useCallback, useEffect, useRef, useState } from "react";
import { track } from "./analytics.js";

// Daily notes: type or dictate what happened → saved on the server → tagged → compared with your data.
// Speech is turned into text by the browser; only the text is sent to BodyData.
const C = { ink: "#2B2E4A", body: "#4A4F6E", muted: "#7A80A6", line: "#E7E8F1", bg: "#F5F6FA", accent: "#5468FF", soft: "#EEF0FF", green: "#1F9D6B", red: "#D64545" };
const card = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 12, padding: 18, marginBottom: 16 };
const h2 = { fontSize: 15, fontWeight: 700, color: C.ink };
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDay = (s) => {
  if (s === ymd()) return "Today"; const y = new Date(); y.setDate(y.getDate() - 1); if (s === ymd(y)) return "Yesterday";
  return new Date(s + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", ...(s.slice(0, 4) !== ymd().slice(0, 4) ? { year: "numeric" } : {}) });
};
const newId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const signed = (e) => `${e.diff > 0 ? "+" : "−"}${Math.abs(e.diff).toLocaleString()}${e.unit ? (e.unit === "h" ? "h" : " " + e.unit) : ""}`;
const toneColor = (t) => t === "good" ? C.green : t === "bad" ? C.red : C.body;

// Shared by the Notes page, the charts (note markers) and AI Coach
export function useNotes(apiURL, apiSecret) {
  const base = (apiURL || "").replace(/\/sync\/?$/, "");
  const [data, setData] = useState(null), [error, setError] = useState("");
  const api = useCallback(async (path, body) => {
    const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "x-api-secret": apiSecret, "x-platform": "web", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Server error ${r.status}`); return j;
  }, [base, apiSecret]);
  const reload = useCallback(async () => {
    try { setData(await api(`/notes?today=${ymd()}`)); setError(""); } catch (e) { setError(e.message); }
  }, [api]);
  useEffect(() => {
    if (!apiSecret) return;
    (async () => {
      // Notes used to live only in this browser: move them to the account once (repeat-safe on the server)
      try {
        const old = JSON.parse(localStorage.getItem("bt_notes") || "[]");
        if (old.length && !localStorage.getItem("bt_notes_moved")) {
          await api("/notes/import", { notes: old.map(n => ({ clientId: "web-" + n.id, text: n.text, day: n.date || String(n.createdAt || "").slice(0, 10) })) });
          localStorage.setItem("bt_notes_moved", "1");
        }
      } catch {}
      reload();
    })();
  }, [apiSecret, api, reload]);
  return { data, notes: data?.notes || [], error, api, reload };
}

// Browser speech recognition. onText gets everything heard since start().
function useDictation(onText) {
  const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const [on, setOn] = useState(false), [err, setErr] = useState("");
  const rec = useRef(null), want = useRef(false), cb = useRef(onText); cb.current = onText;
  const stop = useCallback(() => { want.current = false; setOn(false); try { rec.current?.stop(); } catch {} }, []);
  const start = () => {
    setErr(""); let done = "";
    const r = new SR(); r.continuous = true; r.interimResults = true; r.lang = navigator.language || "en-US";
    let session = "";
    r.onresult = (e) => { if (rec.current !== r) return; session = ""; for (const x of e.results) session += x[0].transcript; cb.current((done + " " + session).replace(/\s+/g, " ").trim()); };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      want.current = false;
      setErr(e.error === "not-allowed" || e.error === "service-not-allowed" ? "Microphone access is blocked. Allow it for this site in your browser, then try again." : e.error === "audio-capture" ? "No microphone found." : "Voice input stopped. Try again, or type the note.");
    };
    // browsers end the session after a pause: keep going until the person taps stop
    r.onend = () => { if (rec.current !== r) return; done = (done + " " + session).trim(); session = ""; if (want.current) { try { r.start(); return; } catch {} } setOn(false); };
    rec.current = r; want.current = true;
    try { r.start(); setOn(true); } catch { want.current = false; setErr("Couldn't start the microphone."); }
  };
  useEffect(() => () => { want.current = false; const r = rec.current; rec.current = null; try { r?.abort(); } catch {} }, []);
  return { supported: !!SR, on, err, start, stop };
}

const Mic = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>;
const chip = { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, borderRadius: 7, padding: "3px 8px", background: C.soft, color: C.accent };

function Composer({ api, onSaved }) {
  const [text, setText] = useState(() => { try { return localStorage.getItem("bt_note_draft") || ""; } catch { return ""; } });
  const [day, setDay] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const before = useRef(""), spoke = useRef(false), cid = useRef(newId());
  useEffect(() => { try { localStorage.setItem("bt_note_draft", text); } catch {} }, [text]);
  const mic = useDictation((heard) => { spoke.current = true; setText((before.current ? before.current + " " : "") + heard); });
  const save = async () => {
    if (!text.trim() || busy) return;
    mic.stop(); setBusy(true); setMsg("");
    try {
      const { note } = await api("/notes", { text, day: day || ymd(), dayPicked: !!day, today: ymd(), via: spoke.current ? "voice" : "text", clientId: cid.current });
      track("note_logged", { via: spoke.current ? "voice" : "text" });
      setText(""); setDay(""); spoke.current = false; cid.current = newId();
      setMsg(`Saved for ${fmtDay(note.day).replace(/^(Today|Yesterday)$/, s => s.toLowerCase())}${note.tags.length ? `, tagged ${note.tags.map(t => t.label).join(", ")}` : ""}.`);
      onSaved();
    } catch (e) { setMsg("⚠ " + e.message + " Your note is still here."); }
    setBusy(false);
  };
  return (
    <div style={card}>
      <label htmlFor="bt-note" style={h2}>What happened today?</label>
      <textarea id="bt-note" value={text} disabled={busy} onChange={e => { setText(e.target.value); if (mic.on) mic.stop(); }} rows={4} maxLength={4000}
        onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(); }}
        placeholder="Ate out at Chili's and had 4 cookies. Went to bed late."
        style={{ width: "100%", boxSizing: "border-box", marginTop: 10, border: `1px solid ${mic.on ? C.accent : C.line}`, borderRadius: 10, padding: "11px 13px", fontSize: 14.5, lineHeight: 1.55, color: C.ink, fontFamily: "inherit", resize: "vertical", background: "#fff" }} />
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
        {mic.supported && <button className="bt-btn" disabled={busy} aria-pressed={mic.on} onClick={() => { if (mic.on) return mic.stop(); before.current = text.trim(); mic.start(); }}
          style={{ display: "inline-flex", alignItems: "center", gap: 7, ...(mic.on ? { background: C.red, borderColor: C.red, color: "#fff" } : {}) }}><Mic />{mic.on ? "Stop" : "Speak"}</button>}
        <label style={{ fontSize: 12.5, color: C.muted, display: "inline-flex", alignItems: "center", gap: 7 }}>Day
          <input type="date" className="bt-date" style={{ width: "auto", marginTop: 0 }} value={day || ymd()} max={ymd()} onChange={e => setDay(e.target.value)} /></label>
        <span style={{ flex: 1 }} />
        <button className="bt-btn" onClick={save} disabled={busy || !text.trim()} style={{ background: C.accent, borderColor: C.accent, color: "#fff", opacity: busy || !text.trim() ? .5 : 1 }}>{busy ? "Saving…" : "Save note"}</button>
      </div>
      <div role="status" style={{ fontSize: 12.5, marginTop: msg || mic.err || mic.on || !mic.supported ? 10 : 0, color: (msg.startsWith("⚠") || mic.err) ? C.red : C.muted }}>
        {mic.err || (mic.on ? "Listening. Tap Stop when you're done." : msg || (!mic.supported ? "Voice input isn't available in this browser. Use Chrome, Edge or Safari, or the iPhone app." : ""))}</div>
    </div>);
}

function Patterns({ data }) {
  const { patterns, learning, minDays } = data;
  const soon = learning.filter(l => l.need > 0).slice(0, 8), flat = learning.filter(l => !l.need);
  if (!patterns.length && !learning.length) return null;
  return (
    <div style={card}>
      <div style={h2}>What your notes show</div>
      <div style={{ fontSize: 12.5, color: C.muted, marginTop: 3 }}>{patterns.length ? "How days with each tag compare with your ordinary days. These are patterns, not proof of cause." : `Once a tag has ${minDays} different days, it's compared with your ordinary days.`}</div>
      {patterns.map(p => <div key={p.key} style={{ borderTop: `1px solid ${C.line}`, marginTop: 14, paddingTop: 14 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}><b style={{ color: C.ink, fontSize: 14 }}>{p.label}</b><span style={{ fontSize: 12, color: C.muted }}>{p.days} days</span></div>
        {p.effects.map(e => <div key={e.key} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 10, alignItems: "baseline", marginTop: 8, fontSize: 13.5 }}>
          <span style={{ color: C.body }}>{e.label}, {e.when} <span style={{ color: C.muted, fontSize: 12 }}>· {e.hits} of {e.n} times{e.strength === "early" ? " · early signal" : ""}</span></span>
          <b style={{ color: toneColor(e.tone), fontVariantNumeric: "tabular-nums" }}>{signed(e)}</b></div>)}
      </div>)}
      {(soon.length > 0 || flat.length > 0) && <div style={{ borderTop: `1px solid ${C.line}`, marginTop: 14, paddingTop: 12, fontSize: 12.5, color: C.muted, lineHeight: 1.7 }}>
        {soon.length > 0 && <div><b style={{ color: C.body }}>Still learning:</b> {soon.map(l => `${l.label} (${l.need} more day${l.need === 1 ? "" : "s"})`).join(", ")}</div>}
        {flat.length > 0 && <div><b style={{ color: C.body }}>No clear effect so far:</b> {flat.map(l => l.label).join(", ")}</div>}
      </div>}
    </div>);
}

function NoteRow({ n, api, reload }) {
  const [edit, setEdit] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const run = async (path, body) => { setBusy(true); setErr(""); try { await api(path, { ...body, today: ymd() }); await reload(); setEdit(null); } catch (e) { setErr(e.message); } setBusy(false); };
  const link = { border: 0, background: "none", color: C.muted, fontSize: 12, cursor: "pointer", fontFamily: "inherit", padding: "2px 4px" };
  return (
    <div style={{ ...card, marginBottom: 10, padding: "14px 16px", opacity: busy ? .6 : 1 }}>
      {edit ? <>
        <textarea aria-label="Edit note" value={edit.text} rows={3} onChange={e => setEdit({ ...edit, text: e.target.value })} style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${C.line}`, borderRadius: 8, padding: 10, fontSize: 14, fontFamily: "inherit", color: C.ink }} />
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <input aria-label="Day" type="date" className="bt-date" style={{ width: "auto", marginTop: 0 }} max={ymd()} value={edit.day} onChange={e => setEdit({ ...edit, day: e.target.value })} />
          <span style={{ flex: 1 }} /><button className="bt-btn" onClick={() => setEdit(null)}>Cancel</button>
          <button className="bt-btn" disabled={busy || !edit.text.trim()} onClick={() => run(`/notes/${n.id}`, edit)} style={{ background: C.accent, borderColor: C.accent, color: "#fff" }}>Save</button></div>
      </> : <>
        <div style={{ fontSize: 14, lineHeight: 1.55, color: C.ink, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{n.text}</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
          {n.tags.map(t => <span key={t.key} style={chip}>{t.label}<button aria-label={`Remove tag ${t.label}`} disabled={busy} onClick={() => run(`/notes/${n.id}`, { tags: n.tags.filter(x => x.key !== t.key) })} style={{ border: 0, background: "none", color: "inherit", cursor: "pointer", padding: 0, fontSize: 14, lineHeight: 1 }}>×</button></span>)}
          <span style={{ flex: 1 }} />
          <button style={link} onClick={() => setEdit({ text: n.text, day: n.day })}>Edit</button>
          <button style={link} disabled={busy} onClick={() => { if (window.confirm("Delete this note? This can't be undone.")) run(`/notes/${n.id}/delete`, {}); }}>Delete</button>
        </div>
        {n.effects.length > 0 && <div style={{ display: "flex", gap: "4px 14px", flexWrap: "wrap", marginTop: 10, paddingTop: 10, borderTop: `1px solid ${C.line}`, fontSize: 12.5, color: C.muted }}>
          <span>Compared with the days before:</span>
          {n.effects.map(e => <span key={e.key} title={e.when}>{e.label} <b style={{ color: toneColor(e.tone) }}>{signed(e)}</b></span>)}</div>}
      </>}
      {err && <div style={{ color: C.red, fontSize: 12.5, marginTop: 8 }}>{err}</div>}
    </div>);
}

export function NotesPanel({ store, apiSecret }) {
  const { data, error, api, reload } = store;
  const [tag, setTag] = useState(""), [max, setMax] = useState(50);
  useEffect(() => { if (apiSecret) reload(); }, []);   // effects change as new data syncs
  if (!apiSecret) return <div className="bt-pad" style={{ padding: 28, color: C.muted }}>Connect your account on the Sync page to log notes.</div>;
  const tags = new Map(); for (const n of data?.notes || []) for (const t of n.tags) tags.set(t.key, { ...t, n: (tags.get(t.key)?.n || 0) + 1 });
  const sel = tags.has(tag) ? tag : "", list = (data?.notes || []).filter(n => !sel || n.tags.some(t => t.key === sel)), shown = list.slice(0, max);
  return (
    <div className="bt-pad" style={{ padding: "18px 28px 40px", maxWidth: 820, fontFamily: "'Inter',system-ui,sans-serif" }}>
      <Composer api={api} onSaved={reload} />
      {error && <div style={{ ...card, color: C.red, fontSize: 13 }}>{error} <button className="bt-btn" style={{ marginLeft: 8 }} onClick={reload}>Try again</button></div>}
      {!data && !error && <div style={{ color: C.muted, fontSize: 13 }}>Loading your notes…</div>}
      {data && <Patterns data={data} />}
      {tags.size > 1 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "20px 0 12px" }}>
        {[{ key: "", label: "All", n: data.notes.length }, ...[...tags.values()].sort((a, b) => b.n - a.n).slice(0, 14)].map(t => <button key={t.key} aria-pressed={sel === t.key} onClick={() => setTag(t.key)}
          style={{ ...chip, border: 0, cursor: "pointer", fontFamily: "inherit", padding: "5px 10px", ...(sel === t.key ? { background: C.accent, color: "#fff" } : { background: "#fff", color: C.body, boxShadow: `inset 0 0 0 1px ${C.line}` }) }}>{t.label} {t.n}</button>)}</div>}
      {data && !data.notes.length && <div style={{ ...card, color: C.muted, fontSize: 13.5, lineHeight: 1.6 }}>No notes yet. Log anything that might affect your body: meals out, drinks, a late night, stress, travel, a new supplement. Each note is marked on your charts, and repeated ones are compared with your data.</div>}
      {shown.map((n, i) => <React.Fragment key={n.id}>
        {n.day !== shown[i - 1]?.day && <div style={{ fontSize: 12.5, fontWeight: 700, color: C.body, margin: "18px 0 8px" }}>{fmtDay(n.day)}</div>}
        <NoteRow n={n} api={api} reload={reload} /></React.Fragment>)}
      {list.length > max && <button className="bt-btn" onClick={() => setMax(m => m + 50)}>Show more</button>}
    </div>);
}
