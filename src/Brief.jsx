import React, { useCallback, useEffect, useState } from "react";
import { track } from "./analytics.js";

// Daily coaching brief: written by the server each morning (also sent by push and email).
// Its 3-action plan ticks itself off from the data; tap an action to tick it by hand.
const C = { ink: "#2B2E4A", body: "#4A4F6E", muted: "#7A80A6", line: "#E7E8F1", accent: "#5468FF", soft: "#EEF0FF", green: "#1F9D6B", red: "#D64545" };
const card = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 12, padding: 18, marginBottom: 16 };
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDay = (s) => {
  if (s === ymd()) return "Today"; const y = new Date(); y.setDate(y.getDate() - 1); if (s === ymd(y)) return "Yesterday";
  return new Date(s + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
};
const num = (x) => x >= 1000 ? Math.round(x).toLocaleString() : String(Math.round(x * 10) / 10);

export function useBriefs(apiURL, apiSecret) {
  const base = (apiURL || "").replace(/\/sync\/?$/, "");
  const [data, setData] = useState(null), [error, setError] = useState("");
  const api = useCallback(async (path, body) => {
    const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "x-api-secret": apiSecret, "x-platform": "web", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Server error ${r.status}`); return j;
  }, [base, apiSecret]);
  const reload = useCallback(async () => { try { setData(await api("/coaching/briefs")); setError(""); } catch (e) { setError(e.message); } }, [api]);
  useEffect(() => { if (apiSecret) reload(); }, [apiSecret, reload]);
  return { data, error, setError, api, reload, setData };
}

// Bold, headings, bullets; the "Today's plan" section is shown as the checklist instead
const withoutPlan = (md) => md.replace(/\n#{1,4}\s*Today['’]s plan[\s\S]*$/i, "");
function Md({ text }) {
  const inline = (s) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.startsWith("**") ? <b key={i} style={{ color: C.ink }}>{p.slice(2, -2)}</b> : p);
  return text.split("\n").map(l => l.trim()).filter(Boolean).map((l, i) => {
    if (/^#{1,4}\s/.test(l)) return <div key={i} style={{ fontSize: 15, fontWeight: 700, color: C.ink, margin: "16px 0 6px" }}>{inline(l.replace(/^#+\s*/, ""))}</div>;
    const li = l.match(/^(?:[-*•]|\d+[.)])\s+(.*)/);
    if (li) return <div key={i} style={{ display: "flex", gap: 8, margin: "0 0 6px", color: C.body, fontSize: 14, lineHeight: 1.55 }}><span style={{ color: C.accent, fontWeight: 700 }}>•</span><span>{inline(li[1])}</span></div>;
    if (/^\*\*today['’]s tip/i.test(l)) return <div key={i} style={{ background: C.soft, borderRadius: 10, padding: "12px 14px", fontSize: 14.5, color: C.ink, lineHeight: 1.55, marginBottom: 6 }}>{inline(l)}</div>;
    return <p key={i} style={{ margin: "0 0 8px", color: C.body, fontSize: 14, lineHeight: 1.55 }}>{inline(l)}</p>;
  });
}

function Plan({ brief, streak, onToggle, busy }) {
  const acts = brief.actions || [], done = acts.filter(a => a.status === "done").length;
  const detail = (a) => a.by === "you" ? (a.status === "done" ? "Checked off by you" : "Marked not done")
    : a.value != null && a.metric ? `${num(a.value)} of ${num(a.target)}${a.status === "open" ? " so far" : ""}` : a.status === "no data" ? "No data for that day" : "";
  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 10 }}>
        <div style={{ flex: 1, fontSize: 15, fontWeight: 700, color: C.ink }}>{brief.day === ymd() ? "Today's plan" : "The plan"}</div>
        <div style={{ fontSize: 12, fontWeight: 700, color: streak > 1 ? "#E8590C" : C.muted }}>{streak > 1 ? `🔥 ${streak}-day streak` : `${done} of ${acts.length} done`}</div>
      </div>
      {acts.map((a, i) => (
        <button key={i} disabled={busy != null} onClick={() => onToggle(i, a)} style={{ display: "flex", gap: 10, alignItems: "flex-start", width: "100%", textAlign: "left", background: "none", border: "none", padding: "8px 0", cursor: "pointer", fontFamily: "inherit" }}>
          <span style={{ fontSize: 18, lineHeight: "20px", color: a.status === "done" ? C.green : a.status === "missed" ? C.red : C.muted }}>{a.status === "done" ? "✔︎" : a.status === "missed" ? "✕" : "○"}</span>
          <span style={{ flex: 1 }}>
            <span style={{ fontSize: 14, color: C.ink, textDecoration: a.status === "done" ? "line-through" : "none" }}>{a.text}</span>
            {detail(a) && <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 2 }}>{detail(a)}</span>}
          </span>
          {busy === i && <span style={{ fontSize: 12, color: C.muted }}>…</span>}
        </button>))}
      <div style={{ fontSize: 11.5, color: C.muted, marginTop: 6 }}>Steps, food and sleep tick off on their own as your data syncs. Click to tick one yourself.</div>
    </div>);
}

// Which apps are still sending data: green = current, amber = late, red = stopped
const DOT = { green: C.green, amber: "#E8A317", red: C.red };
const when = (n) => n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
export function FeedsCard({ status }) {
  const feeds = status?.feeds || []; if (!feeds.length) return null;
  const bad = feeds.filter(f => f.status !== "green").length;
  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
        <div style={{ flex: 1, fontSize: 15, fontWeight: 700, color: C.ink }}>Your data feeds</div>
        <div style={{ fontSize: 12, fontWeight: 700, color: bad ? C.red : C.green }}>{bad ? `${bad} need${bad === 1 ? "s" : ""} a look` : "All sending"}</div>
      </div>
      {status.phone?.status !== "green" && <div style={{ fontSize: 12.5, color: C.red, marginBottom: 6 }}>{status.phone?.hours != null ? `The BodyData iPhone app last synced ${status.phone.hours} h ago. Open it on your iPhone (unlocked) so every feed below is current.` : "Your iPhone hasn't synced yet."}</div>}
      {feeds.map(f => (
        <div key={f.name} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "5px 0" }}>
          <span style={{ width: 9, height: 9, borderRadius: 5, background: DOT[f.status], flexShrink: 0, transform: "translateY(-1px)" }} />
          <span style={{ flex: 1 }}><b style={{ fontSize: 14, color: C.ink }}>{f.name}</b>
            {f.provides?.length > 0 && <span style={{ fontSize: 12, color: C.muted }}> · {f.provides.join(", ")}</span>}</span>
          <span style={{ fontSize: 12.5, color: f.status === "green" ? C.muted : DOT[f.status], whiteSpace: "nowrap" }}>{f.kind === "workouts" ? "Last workout" : f.kind === "weigh-ins" ? "Last weigh-in" : "Last data"} {when(f.daysSince)}</span>
        </div>))}
      {bad > 0 && <div style={{ fontSize: 11.5, color: C.muted, marginTop: 6 }}>Red means an app stopped sending. Open it (or wear and charge the device), and open BodyData on your iPhone while it's unlocked. If it stays red, check iPhone Settings → Health → Data Access & Devices.</div>}
    </div>);
}

export function BriefPanel({ store, onAsk }) {
  const { data, error, setError, api, reload, setData } = store;
  const [sel, setSel] = useState(() => { try { return new URLSearchParams(window.location.search).get("day"); } catch { return null; } });
  const [busy, setBusy] = useState(null), [making, setMaking] = useState(false);
  useEffect(() => { track("brief_viewed"); }, []);
  const briefs = data?.briefs || [], cur = briefs.find(b => b.day === sel) || briefs[0];
  const toggle = async (i, a) => {
    setBusy(i);
    try { const r = await api("/coaching/actions", { day: cur.day, index: i, done: a.status !== "done" }); setData({ ...data, briefs: briefs.map(b => b.day === cur.day ? { ...b, actions: r.actions } : b) }); track("brief_action_toggled"); }
    catch (e) { setError(e.message); } finally { setBusy(null); }
  };
  const makeNow = async () => { setMaking(true); try { await api("/coaching/run", { send: false }); setSel(ymd()); await reload(); } catch (e) { setError(e.message); } finally { setMaking(false); } };
  if (!data && !error) return <div style={{ color: C.muted, padding: 20 }}>Loading your brief…</div>;
  return (
    <div style={{ maxWidth: 720 }}>
      {error && <div style={{ color: C.red, fontSize: 13, marginBottom: 12 }}>{error}</div>}
      {cur ? (<>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.4, color: C.accent, textTransform: "uppercase" }}>Coaching brief</div>
        <div style={{ fontSize: 24, fontWeight: 800, color: C.ink, margin: "2px 0 14px" }}>{fmtDay(cur.day)}</div>
        <div style={card}><Md text={cur.actions?.length ? withoutPlan(cur.text) : cur.text} /></div>
        {cur.actions?.length > 0 && <Plan brief={cur} streak={data.streak || 0} onToggle={toggle} busy={busy} />}
        <FeedsCard status={data.feeds} />
        {onAsk && <button className="bt-btn" onClick={() => onAsk(`About ${cur.day === ymd() ? "today's" : `my ${fmtDay(cur.day)}`} coaching brief: why are these the right 3 actions for me, and what should I do instead if I can't do one of them?`)} style={{ marginBottom: 10 }}>Ask about this brief</button>}
        <div style={{ fontSize: 11.5, color: C.muted, marginBottom: 20 }}>From your own data. Not medical advice.</div>
      </>) : data && (
        <div style={card}><div style={{ fontWeight: 700, color: C.ink, marginBottom: 6 }}>No brief yet</div>
          <div style={{ color: C.body, fontSize: 14 }}>Every morning, once last night's sleep has synced, your coach compares yesterday and last night with your week and sends you a plan for the day.</div></div>)}
      {data && !briefs.some(b => b.day === ymd()) && <button className="bt-btn" disabled={making} onClick={makeNow} style={{ marginBottom: 20 }}>{making ? "Writing your brief…" : "Get today's brief now"}</button>}
      {briefs.length > 1 && <>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.4, color: C.accent, textTransform: "uppercase", margin: "6px 0 8px" }}>Earlier briefs</div>
        {briefs.map(b => (
          <button key={b.day} onClick={() => { setSel(b.day); window.scrollTo({ top: 0, behavior: "smooth" }); }} style={{ ...card, display: "block", width: "100%", textAlign: "left", cursor: "pointer", fontFamily: "inherit", padding: 12, marginBottom: 8 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: b.day === cur?.day ? C.accent : C.ink }}>{fmtDay(b.day)}</div>
            <div style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>{b.push}</div>
          </button>))}
      </>}
    </div>);
}

// Home: today's tip, one click to the full brief
export function TodayBriefCard({ store, onOpen }) {
  const b = store.data?.briefs?.[0]; if (!b) return null;
  const acts = b.actions || [], done = acts.filter(a => a.status === "done").length;
  return (
    <button onClick={onOpen} className="bt-card" style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", marginTop: 16, padding: "14px 18px", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}>
      <span style={{ fontSize: 20 }}>✨</span>
      <span style={{ flex: 1 }}>
        <b style={{ color: C.ink, fontSize: 14 }}>{b.day === ymd() ? "Today's brief" : `Latest brief · ${fmtDay(b.day)}`}</b>
        {acts.length > 0 && b.day === ymd() && <span style={{ fontSize: 12, color: C.muted, marginLeft: 8 }}>{done} of {acts.length} done</span>}<br />
        <span style={{ fontSize: 12.5, color: C.body }}>{b.push}</span>
      </span>
      <span style={{ color: C.accent, fontWeight: 600, fontSize: 13 }}>Open →</span>
    </button>);
}
