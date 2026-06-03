/**
 * AdminIngest.jsx
 *
 * Full ingest pipeline management UI.
 * Tabs: Sources | Jobs | Add Source
 *
 * Import and render inside Admin panel as a new tab.
 */
import { useState, useEffect, useCallback } from "react";
import {
  ingestApi,
  SOURCE_TYPES, SOURCE_TYPE_LABELS, DEFAULT_CONFIGS, SUGGESTED_SUBREDDITS,
} from "./lib/ingest-api.js";

const ACCENT = "#c97b2a";
const DARK   = "#1a1714";
const CREAM  = "#faf8f5";
const BORDER = "#e8e2d9";
const MUTED  = "#7a7470";

const ALL_TOPICS = ["Health","Home","Productivity","Finance","Relationships","Food","Sleep","Focus","Cooking"];

const mono  = { fontFamily:"'DM Mono', monospace" };
const serif = { fontFamily:"'Playfair Display', serif" };
const bodyF = { fontFamily:"'Lora', serif" };

// ── Status badges ─────────────────────────────────────────────────────────────

const STATUS_COLORS = {
  pending: { bg:"#f5f5f5",  text:"#888" },
  running: { bg:"#fef3e2",  text:"#8a5000" },
  done:    { bg:"#e8f4e8",  text:"#2a6b2a" },
  failed:  { bg:"#fff0f0",  text:"#c0392b" },
};

function StatusBadge({ status }) {
  const c = STATUS_COLORS[status] || STATUS_COLORS.pending;
  return (
    <span style={{ ...mono, fontSize:"9px", letterSpacing:"0.1em", textTransform:"uppercase", padding:"3px 8px", borderRadius:"2px", background:c.bg, color:c.text, fontWeight:600 }}>
      {status}
    </span>
  );
}

function TypeBadge({ type }) {
  const colors = {
    reddit:  { bg:"#fff2e8", text:"#c95c00" },
    youtube: { bg:"#fff0f0", text:"#c0392b" },
    book:    { bg:"#e8eef8", text:"#1a4f7a" },
    rss:     { bg:"#f0f8e8", text:"#2a6b2a" },
    hn:      { bg:"#fff4e0", text:"#8a5000" },
  };
  const c = colors[type] || { bg:"#f0f0f0", text:"#555" };
  return (
    <span style={{ ...mono, fontSize:"9px", letterSpacing:"0.1em", textTransform:"uppercase", padding:"3px 8px", borderRadius:"2px", background:c.bg, color:c.text, fontWeight:600 }}>
      {SOURCE_TYPE_LABELS[type] || type}
    </span>
  );
}

// ── Shared atoms ──────────────────────────────────────────────────────────────

function Btn({ children, variant="primary", onClick, style={}, disabled=false, small=false, loading=false }) {
  const base = { border:"none", borderRadius:"2px", cursor:disabled||loading?"not-allowed":"pointer", ...mono, letterSpacing:"0.06em", fontSize:small?"11px":"12px", fontWeight:500, padding:small?"6px 14px":"10px 22px", opacity:disabled||loading?0.6:1, transition:"filter 0.15s" };
  const variants = {
    primary: { background:DARK,          color:CREAM },
    accent:  { background:ACCENT,        color:"#fff" },
    ghost:   { background:"transparent", color:MUTED,     border:`1.5px solid ${BORDER}` },
    danger:  { background:"transparent", color:"#c0392b", border:"1.5px solid #f5c6c6" },
    success: { background:"#2a6b2a",     color:"#fff" },
  };
  return (
    <button onClick={onClick} disabled={disabled||loading}
      style={{ ...base, ...variants[variant], ...style }}
      onMouseEnter={e=>{ if(!disabled&&!loading) e.currentTarget.style.filter="brightness(0.88)"; }}
      onMouseLeave={e=>{ e.currentTarget.style.filter=""; }}
    >{loading?"…":children}</button>
  );
}

function Inp({ label, value, onChange, placeholder, type="text" }) {
  return (
    <div style={{ marginBottom:"12px" }}>
      {label && <label style={{ display:"block", ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"5px" }}>{label}</label>}
      <input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}
        style={{ width:"100%", padding:"8px 12px", border:`1.5px solid ${BORDER}`, borderRadius:"2px", fontSize:"13px", ...bodyF, color:DARK, background:"#fff", outline:"none", boxSizing:"border-box" }}/>
    </div>
  );
}

function Sel({ label, value, onChange, options }) {
  return (
    <div style={{ marginBottom:"12px" }}>
      {label && <label style={{ display:"block", ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"5px" }}>{label}</label>}
      <select value={value} onChange={e=>onChange(e.target.value)}
        style={{ width:"100%", padding:"8px 12px", border:`1.5px solid ${BORDER}`, borderRadius:"2px", fontSize:"13px", ...bodyF, color:DARK, background:"#fff", outline:"none", appearance:"none", boxSizing:"border-box" }}>
        {options.map(o => typeof o === "string"
          ? <option key={o} value={o}>{o}</option>
          : <option key={o.value} value={o.value}>{o.label}</option>
        )}
      </select>
    </div>
  );
}

function ErrBanner({ msg }) {
  if (!msg) return null;
  return <div style={{ background:"#fff0f0", border:"1px solid #ffc9c0", borderRadius:"2px", padding:"8px 14px", marginBottom:"14px", ...mono, fontSize:"11px", color:"#c0392b" }}>{msg}</div>;
}

function Skeleton({ w="100%", h="14px", mb="6px" }) {
  return <div style={{ width:w, height:h, background:"#ede8e1", borderRadius:"2px", marginBottom:mb, animation:"pulse 1.4s ease infinite" }}/>;
}

// ── Sources tab ───────────────────────────────────────────────────────────────

function SourcesList({ onAdd, showToast }) {
  const [sources,  setSources]  = useState([]);
  const [jobs,     setJobs]     = useState({});   // sourceId → latest job
  const [loading,  setLoading]  = useState(true);
  const [running,  setRunning]  = useState({});   // sourceId → bool
  const [err,      setErr]      = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [srcs, allJobs] = await Promise.all([
        ingestApi.listSources(),
        ingestApi.listJobs(),
      ]);
      setSources(srcs);
      // Index latest job per source
      const bySource = {};
      allJobs.forEach(j => {
        if (!bySource[j.source_id] || j.id > bySource[j.source_id].id) {
          bySource[j.source_id] = j;
        }
      });
      setJobs(bySource);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const triggerRun = async (source) => {
    setRunning(r => ({ ...r, [source.id]: true }));
    try {
      await ingestApi.runSource(source.id);
      showToast(`Job started for "${source.name}"`);
      setTimeout(load, 1500); // refresh after brief delay
    } catch (e) {
      showToast(`Error: ${e.message}`);
    } finally {
      setRunning(r => ({ ...r, [source.id]: false }));
    }
  };

  const toggleEnabled = async (source) => {
    try {
      await ingestApi.updateSource(source.id, { ...source, enabled: !source.enabled });
      setSources(prev => prev.map(s => s.id === source.id ? { ...s, enabled: !s.enabled } : s));
    } catch (e) { showToast(`Error: ${e.message}`); }
  };

  const deleteSource = async (source) => {
    if (!confirm(`Delete "${source.name}"? This cannot be undone.`)) return;
    try {
      await ingestApi.deleteSource(source.id);
      setSources(prev => prev.filter(s => s.id !== source.id));
      showToast("Source deleted");
    } catch (e) { showToast(`Error: ${e.message}`); }
  };

  if (loading) return (
    <div style={{ border:`1px solid ${BORDER}`, borderRadius:"2px", overflow:"hidden" }}>
      {[1,2,3].map(i=>(
        <div key={i} style={{ padding:"16px 20px", borderBottom:`1px solid ${BORDER}`, background:"#fff" }}>
          <Skeleton w="200px" h="14px" mb="8px"/><Skeleton w="80px" h="10px" mb="0"/>
        </div>
      ))}
    </div>
  );

  return (
    <div>
      <ErrBanner msg={err}/>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:"16px" }}>
        <div style={{ ...mono, fontSize:"11px", color:MUTED }}>{sources.length} source{sources.length!==1?"s":""} configured</div>
        <Btn variant="accent" small onClick={onAdd}>+ Add source</Btn>
      </div>

      {sources.length === 0 && (
        <div style={{ textAlign:"center", padding:"60px 0", border:`1.5px dashed ${BORDER}`, borderRadius:"2px" }}>
          <div style={{ ...serif, fontSize:"18px", color:"#bbb", fontStyle:"italic", marginBottom:"10px" }}>No sources yet</div>
          <Btn variant="ghost" small onClick={onAdd}>Add your first source →</Btn>
        </div>
      )}

      {sources.length > 0 && (
        <div style={{ border:`1px solid ${BORDER}`, borderRadius:"2px", overflow:"hidden" }}>
          {sources.map((s, i) => {
            const latestJob = jobs[s.id];
            return (
              <div key={s.id} style={{ display:"flex", alignItems:"center", gap:"16px", padding:"14px 20px", borderBottom:i<sources.length-1?`1px solid ${BORDER}`:"none", background:s.enabled?"#fff":"#fafafa", opacity:s.enabled?1:0.65 }}>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", gap:"8px", alignItems:"center", marginBottom:"4px", flexWrap:"wrap" }}>
                    <TypeBadge type={s.source_type}/>
                    <span style={{ ...serif, fontSize:"14px", fontWeight:700, color:DARK }}>{s.name}</span>
                    {!s.enabled && <span style={{ ...mono, fontSize:"9px", color:"#bbb" }}>DISABLED</span>}
                  </div>
                  <div style={{ display:"flex", gap:"12px", alignItems:"center", flexWrap:"wrap" }}>
                    <span style={{ ...mono, fontSize:"10px", color:MUTED }}>{s.schedule}</span>
                    {s.topics?.length > 0 && (
                      <span style={{ ...mono, fontSize:"10px", color:MUTED }}>{s.topics.join(", ")}</span>
                    )}
                    {latestJob && (
                      <span style={{ display:"flex", alignItems:"center", gap:"6px" }}>
                        <StatusBadge status={latestJob.status}/>
                        {latestJob.status==="done" && (
                          <span style={{ ...mono, fontSize:"10px", color:MUTED }}>
                            {latestJob.tidbits_created} tidbits ·{" "}
                            {latestJob.finished_at ? new Date(latestJob.finished_at).toLocaleDateString() : ""}
                          </span>
                        )}
                        {latestJob.status==="failed" && (
                          <span style={{ ...mono, fontSize:"10px", color:"#c0392b" }} title={latestJob.error_log}>failed</span>
                        )}
                      </span>
                    )}
                    {s.last_run_at && !latestJob && (
                      <span style={{ ...mono, fontSize:"10px", color:MUTED }}>last run {new Date(s.last_run_at).toLocaleDateString()}</span>
                    )}
                  </div>
                </div>
                <div style={{ display:"flex", gap:"6px", flexShrink:0 }}>
                  <Btn variant="success" small loading={running[s.id]} onClick={()=>triggerRun(s)}>▶ Run</Btn>
                  <Btn variant="ghost"   small onClick={()=>toggleEnabled(s)}>{s.enabled?"Pause":"Enable"}</Btn>
                  <Btn variant="danger"  small onClick={()=>deleteSource(s)}>✕</Btn>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Jobs tab ──────────────────────────────────────────────────────────────────

function JobsList({ showToast }) {
  const [jobs,    setJobs]    = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded,setExpanded]= useState(null); // job id with candidates open

  useEffect(() => {
    ingestApi.listJobs()
      .then(setJobs)
      .catch(e => console.error(e))
      .finally(() => setLoading(false));
  }, []);

  const loadCandidates = async (jobId) => {
    if (expanded === jobId) { setExpanded(null); return; }
    setExpanded(jobId);
  };

  if (loading) return <div style={{ ...mono, fontSize:"12px", color:"#bbb", padding:"24px 0" }}>Loading jobs…</div>;

  if (jobs.length === 0) return (
    <div style={{ textAlign:"center", padding:"60px 0", ...mono, fontSize:"12px", color:"#bbb" }}>
      No jobs run yet. Trigger a source to start.
    </div>
  );

  return (
    <div style={{ border:`1px solid ${BORDER}`, borderRadius:"2px", overflow:"hidden" }}>
      {/* Header */}
      <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr 80px", gap:"12px", padding:"10px 20px", background:"#f5f2ef", borderBottom:`1px solid ${BORDER}` }}>
        {["Source","Status","Raw","Kept","Tidbits",""].map(h=>(
          <div key={h} style={{ ...mono, fontSize:"9px", letterSpacing:"0.12em", textTransform:"uppercase", color:MUTED }}>{h}</div>
        ))}
      </div>
      {jobs.map((j,i) => (
        <div key={j.id}>
          <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr 80px", gap:"12px", padding:"12px 20px", borderBottom:i<jobs.length-1?`1px solid ${BORDER}`:"none", background:"#fff", alignItems:"center" }}>
            <div>
              <div style={{ ...serif, fontSize:"13px", fontWeight:700, color:DARK }}>{j.source_name || `Source #${j.source_id}`}</div>
              <div style={{ ...mono, fontSize:"10px", color:MUTED }}>{j.created_at ? new Date(j.created_at).toLocaleString() : ""}</div>
            </div>
            <StatusBadge status={j.status}/>
            <span style={{ ...mono, fontSize:"12px", color:DARK }}>{j.candidates_raw}</span>
            <span style={{ ...mono, fontSize:"12px", color:DARK }}>{j.candidates_kept}</span>
            <span style={{ ...mono, fontSize:"12px", color:j.tidbits_created>0?"#2a6b2a":DARK, fontWeight:j.tidbits_created>0?700:400 }}>{j.tidbits_created}</span>
            <div style={{ display:"flex", gap:"4px" }}>
              {j.status==="done" && (
                <Btn variant="ghost" small onClick={()=>loadCandidates(j.id)}>{expanded===j.id?"▲":"▼"}</Btn>
              )}
              {j.status==="failed" && (
                <span title={j.error_log} style={{ ...mono, fontSize:"9px", color:"#c0392b", cursor:"help" }}>ⓘ</span>
              )}
            </div>
          </div>
          {expanded===j.id && <CandidateDrawer jobId={j.id}/>}
        </div>
      ))}
    </div>
  );
}

function CandidateDrawer({ jobId }) {
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    ingestApi.listCandidates(jobId)
      .then(setCandidates)
      .catch(console.error)
      .finally(()=>setLoading(false));
  }, [jobId]);

  return (
    <div style={{ background:"#f9f6f3", borderTop:`1px solid ${BORDER}`, padding:"16px 20px" }}>
      <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"12px" }}>
        Candidates from this job ({candidates.length})
      </div>
      {loading && <Skeleton h="12px" mb="8px"/>}
      {candidates.map(c => (
        <div key={c.id} style={{ display:"flex", gap:"12px", alignItems:"flex-start", padding:"8px 12px", background:"#fff", border:`1px solid ${BORDER}`, borderRadius:"2px", marginBottom:"6px" }}>
          <span style={{ ...mono, fontSize:"9px", letterSpacing:"0.08em", textTransform:"uppercase", padding:"2px 7px", borderRadius:"2px", background:c.status==="processed"?"#e8f4e8":c.status==="skipped"?"#f5f5f5":"#fef3e2", color:c.status==="processed"?"#2a6b2a":c.status==="skipped"?"#888":"#8a5000", flexShrink:0, marginTop:"2px" }}>{c.status}</span>
          <div style={{ flex:1, ...bodyF, fontSize:"12px", color:MUTED, lineHeight:1.5 }}>{c.raw_text}</div>
          {c.tidbit_id && <span style={{ ...mono, fontSize:"9px", color:ACCENT, flexShrink:0 }}>→ tidbit #{c.tidbit_id}</span>}
        </div>
      ))}
    </div>
  );
}

// ── Add source form ───────────────────────────────────────────────────────────

function AddSourceForm({ onSaved, showToast }) {
  const [sourceType, setSourceType] = useState("reddit");
  const [name,       setName]       = useState("");
  const [topics,     setTopics]     = useState([]);
  const [schedule,   setSchedule]   = useState("weekly");
  const [config,     setConfig]     = useState({ ...DEFAULT_CONFIGS.reddit });
  const [loading,    setLoading]    = useState(false);
  const [err,        setErr]        = useState("");

  const switchType = (t) => {
    setSourceType(t);
    setConfig({ ...DEFAULT_CONFIGS[t] });
  };

  const toggleTopic = (t) => setTopics(prev => prev.includes(t) ? prev.filter(x=>x!==t) : [...prev,t]);

  const setConfigKey = (k, v) => setConfig(c => ({ ...c, [k]: v }));

  const useSuggested = (s) => {
    setName(s.name);
    setSourceType("reddit");
    setTopics(s.topics);
    setConfig({ ...DEFAULT_CONFIGS.reddit, subreddit: s.name.replace("r/","") });
  };

  const save = async () => {
    if (!name.trim()) { setErr("Name is required"); return; }
    setLoading(true); setErr("");
    try {
      await ingestApi.createSource({ name, source_type: sourceType, config, topics, schedule, enabled: true });
      showToast(`Source "${name}" added ✓`);
      onSaved();
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth:"640px" }}>
      <ErrBanner msg={err}/>

      {/* Source type selector */}
      <div style={{ marginBottom:"20px" }}>
        <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"10px" }}>Source type</div>
        <div style={{ display:"flex", flexWrap:"wrap", gap:"8px" }}>
          {SOURCE_TYPES.map(t => (
            <button key={t} onClick={()=>switchType(t)} style={{ padding:"8px 16px", borderRadius:"2px", ...mono, fontSize:"11px", letterSpacing:"0.06em", cursor:"pointer", background:sourceType===t?DARK:"transparent", color:sourceType===t?CREAM:MUTED, border:`1.5px solid ${sourceType===t?DARK:BORDER}`, transition:"all 0.15s" }}>
              {SOURCE_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </div>

      {/* Suggested subreddits (reddit only) */}
      {sourceType==="reddit" && (
        <div style={{ marginBottom:"20px" }}>
          <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"10px" }}>Quick-add suggested subreddits</div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:"6px" }}>
            {SUGGESTED_SUBREDDITS.map(s => (
              <button key={s.name} onClick={()=>useSuggested(s)} style={{ padding:"5px 12px", borderRadius:"2px", ...mono, fontSize:"10px", letterSpacing:"0.06em", cursor:"pointer", background:"#fff8f2", color:ACCENT, border:`1px solid ${ACCENT}`, transition:"all 0.15s" }}>
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"12px" }}>
        <div style={{ gridColumn:"1/-1" }}>
          <Inp label="Display name" value={name} onChange={setName} placeholder={sourceType==="reddit"?"e.g. r/productivity":sourceType==="youtube"?"e.g. Ali Abdaal":"e.g. Atomic Habits"}/>
        </div>

        {/* Reddit config */}
        {sourceType==="reddit" && <>
          <Inp label="Subreddit" value={config.subreddit||""} onChange={v=>setConfigKey("subreddit",v)} placeholder="productivity"/>
          <Sel label="Sort" value={config.sort||"top"} onChange={v=>setConfigKey("sort",v)} options={["top","hot","new","rising"]}/>
          <Sel label="Time filter" value={config.time_filter||"week"} onChange={v=>setConfigKey("time_filter",v)} options={["day","week","month","year","all"]}/>
          <Inp label="Min score" value={String(config.min_score||200)} onChange={v=>setConfigKey("min_score",parseInt(v)||0)} placeholder="200"/>
          <Inp label="Post limit" value={String(config.limit||50)} onChange={v=>setConfigKey("limit",parseInt(v)||50)} placeholder="50"/>
        </>}

        {/* YouTube config */}
        {sourceType==="youtube" && <>
          <div style={{ gridColumn:"1/-1" }}>
            <Inp label="Channel ID (UCxxxx…)" value={config.channel_id||""} onChange={v=>setConfigKey("channel_id",v)} placeholder="UCxxxxxxxxxxxxx"/>
          </div>
          <Inp label="Channel name" value={config.channel_name||""} onChange={v=>setConfigKey("channel_name",v)} placeholder="Ali Abdaal"/>
          <Inp label="Max videos" value={String(config.max_videos||5)} onChange={v=>setConfigKey("max_videos",parseInt(v)||5)} placeholder="5"/>
        </>}

        {/* Book config */}
        {sourceType==="book" && <>
          <div style={{ gridColumn:"1/-1" }}>
            <Inp label="File path (server-side)" value={config.file_path||""} onChange={v=>setConfigKey("file_path",v)} placeholder="/uploads/books/atomic_habits.epub"/>
          </div>
          <Inp label="Title" value={config.title||""} onChange={v=>setConfigKey("title",v)} placeholder="Atomic Habits"/>
          <Inp label="Author" value={config.author||""} onChange={v=>setConfigKey("author",v)} placeholder="James Clear"/>
          <Sel label="Format" value={config.format||"epub"} onChange={v=>setConfigKey("format",v)} options={["epub","pdf"]}/>
        </>}

        {/* RSS config */}
        {sourceType==="rss" && <>
          <div style={{ gridColumn:"1/-1" }}>
            <Inp label="Feed URL" value={config.url||""} onChange={v=>setConfigKey("url",v)} placeholder="https://jamesclear.com/feed"/>
          </div>
          <Inp label="Max items" value={String(config.max_items||20)} onChange={v=>setConfigKey("max_items",parseInt(v)||20)} placeholder="20"/>
        </>}

        {/* HN config */}
        {sourceType==="hn" && <>
          <Sel label="Type" value={config.type||"top"} onChange={v=>setConfigKey("type",v)} options={["top","ask_hn","show_hn"]}/>
          <Inp label="Min points" value={String(config.min_points||100)} onChange={v=>setConfigKey("min_points",parseInt(v)||100)} placeholder="100"/>
          <Inp label="Limit" value={String(config.limit||30)} onChange={v=>setConfigKey("limit",parseInt(v)||30)} placeholder="30"/>
        </>}
      </div>

      {/* Topics */}
      <div style={{ marginBottom:"16px" }}>
        <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"8px" }}>Default topics for tidbits from this source</div>
        <div style={{ display:"flex", flexWrap:"wrap", gap:"6px" }}>
          {ALL_TOPICS.map(t => {
            const on = topics.includes(t);
            return (
              <button key={t} onClick={()=>toggleTopic(t)} style={{ padding:"6px 14px", borderRadius:"2px", ...mono, fontSize:"10px", letterSpacing:"0.06em", cursor:"pointer", background:on?DARK:"transparent", color:on?CREAM:MUTED, border:`1.5px solid ${on?DARK:BORDER}`, transition:"all 0.15s" }}>{t}</button>
            );
          })}
        </div>
      </div>

      {/* Schedule */}
      <Sel label="Schedule" value={schedule} onChange={setSchedule} options={[{value:"daily",label:"Daily"},{value:"weekly",label:"Weekly"},{value:"manual",label:"Manual only"}]}/>

      <div style={{ display:"flex", gap:"10px", marginTop:"8px" }}>
        <Btn variant="accent" onClick={save} loading={loading}>Save source</Btn>
        <Btn variant="ghost"  onClick={onSaved}>Cancel</Btn>
      </div>
    </div>
  );
}

// ── Root export ───────────────────────────────────────────────────────────────

export default function AdminIngest({ showToast }) {
  const [tab, setTab] = useState("sources"); // sources | jobs | add

  const tabStyle = (active) => ({
    ...mono, fontSize:"11px", letterSpacing:"0.1em", textTransform:"uppercase",
    padding:"8px 18px", cursor:"pointer",
    background:active?DARK:"transparent", color:active?CREAM:MUTED,
    border:`1px solid ${active?DARK:BORDER}`, borderRadius:"2px", transition:"all 0.15s",
  });

  return (
    <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:"28px", flexWrap:"wrap", gap:"12px" }}>
        <div>
          <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.14em", textTransform:"uppercase", color:ACCENT, marginBottom:"6px" }}>Ingest Pipeline</div>
          <h2 style={{ ...serif, fontSize:"24px", fontWeight:900, letterSpacing:"-0.02em", margin:0 }}>Sources & Jobs</h2>
        </div>
        <div style={{ display:"flex", gap:"8px" }}>
          {["sources","jobs","add"].map(t=>(
            <button key={t} onClick={()=>setTab(t)} style={tabStyle(tab===t)}>
              {t==="add"?"+ Add":t}
            </button>
          ))}
        </div>
      </div>

      {tab==="sources" && <SourcesList onAdd={()=>setTab("add")} showToast={showToast}/>}
      {tab==="jobs"    && <JobsList showToast={showToast}/>}
      {tab==="add"     && <AddSourceForm onSaved={()=>setTab("sources")} showToast={showToast}/>}
    </div>
  );
}
