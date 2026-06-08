/**
 * AdminIngest.jsx — Full ingest pipeline management UI
 * Supports all 10 source types with type-specific config forms.
 */
import { useState, useEffect, useCallback } from "react";
import {
  ingestApi,
  SOURCE_TYPES, SOURCE_TYPE_LABELS, SOURCE_TYPE_ICONS, DEFAULT_CONFIGS,
  SUGGESTED_SUBREDDITS, SUGGESTED_PODCASTS, SUGGESTED_SUBSTACKS, SUGGESTED_TWITTER, SUGGESTED_WIKIPEDIA,
} from "./lib/ingest-api.js";
import { suggestTopics, scoreActionability } from "./lib/nlp.js";
import { FEATURES } from "./lib/features.js";

const ACCENT = "#c97b2a", DARK = "#1a1714", CREAM = "#faf8f5", BORDER = "#e8e2d9", MUTED = "#7a7470";
const ALL_TOPICS = ["Health","Home","Productivity","Finance","Relationships","Food","Sleep","Focus","Cooking"];
const mono  = { fontFamily:"'DM Mono', monospace" };
const serif = { fontFamily:"'Playfair Display', serif" };
const bodyF = { fontFamily:"'Lora', serif" };

const STATUS_COLORS = {
  pending: { bg:"#f5f5f5", text:"#888" },
  running: { bg:"#fef3e2", text:"#8a5000" },
  done:    { bg:"#e8f4e8", text:"#2a6b2a" },
  failed:  { bg:"#fff0f0", text:"#c0392b" },
};

// ── Atoms ─────────────────────────────────────────────────────────────────────

function Btn({ children, variant="primary", onClick, style={}, disabled=false, small=false, loading=false }) {
  const variants = {
    primary: { background:DARK,          color:CREAM, border:"none" },
    accent:  { background:ACCENT,        color:"#fff", border:"none" },
    ghost:   { background:"transparent", color:MUTED,  border:`1.5px solid ${BORDER}` },
    danger:  { background:"transparent", color:"#c0392b", border:"1.5px solid #f5c6c6" },
    success: { background:"#2a6b2a",     color:"#fff", border:"none" },
  };
  return (
    <button onClick={onClick} disabled={disabled||loading}
      style={{ borderRadius:"2px", cursor:disabled||loading?"not-allowed":"pointer", ...mono, letterSpacing:"0.06em", fontSize:small?"11px":"12px", fontWeight:500, padding:small?"6px 14px":"10px 22px", opacity:disabled||loading?0.6:1, transition:"filter 0.15s", ...variants[variant], ...style }}
      onMouseEnter={e=>{ if(!disabled&&!loading) e.currentTarget.style.filter="brightness(0.88)"; }}
      onMouseLeave={e=>{ e.currentTarget.style.filter=""; }}
    >{loading?"…":children}</button>
  );
}

function Inp({ label, value, onChange, placeholder, type="text", help="" }) {
  return (
    <div style={{ marginBottom:"12px" }}>
      {label && <label style={{ display:"block", ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"5px" }}>{label}</label>}
      <input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}
        style={{ width:"100%", padding:"8px 12px", border:`1.5px solid ${BORDER}`, borderRadius:"2px", fontSize:"13px", ...bodyF, color:DARK, background:"#fff", outline:"none", boxSizing:"border-box" }}/>
      {help && <div style={{ ...mono, fontSize:"9px", color:"#bbb", marginTop:"3px", letterSpacing:"0.06em" }}>{help}</div>}
    </div>
  );
}

function Sel({ label, value, onChange, options }) {
  return (
    <div style={{ marginBottom:"12px" }}>
      {label && <label style={{ display:"block", ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"5px" }}>{label}</label>}
      <select value={value} onChange={e=>onChange(e.target.value)}
        style={{ width:"100%", padding:"8px 12px", border:`1.5px solid ${BORDER}`, borderRadius:"2px", fontSize:"13px", ...bodyF, color:DARK, background:"#fff", outline:"none", appearance:"none", boxSizing:"border-box" }}>
        {options.map(o => typeof o==="string" ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <div style={{ display:"flex", alignItems:"center", gap:"10px", marginBottom:"12px" }}>
      <div onClick={()=>onChange(!checked)} style={{ width:"36px", height:"20px", borderRadius:"10px", background:checked?ACCENT:BORDER, cursor:"pointer", position:"relative", transition:"background 0.2s", flexShrink:0 }}>
        <div style={{ position:"absolute", top:"3px", left:checked?"17px":"3px", width:"14px", height:"14px", borderRadius:"50%", background:"#fff", transition:"left 0.2s" }}/>
      </div>
      {label && <span style={{ ...mono, fontSize:"11px", color:MUTED, letterSpacing:"0.06em" }}>{label}</span>}
    </div>
  );
}

function TagInput({ label, value, onChange, placeholder }) {
  const [input, setInput] = useState("");
  const add = () => { const v = input.trim(); if (v && !value.includes(v)) { onChange([...value, v]); setInput(""); } };
  return (
    <div style={{ marginBottom:"12px" }}>
      {label && <label style={{ display:"block", ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"5px" }}>{label}</label>}
      <div style={{ display:"flex", gap:"6px", marginBottom:"6px" }}>
        <input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter"||e.key===","){e.preventDefault();add();} }} placeholder={placeholder}
          style={{ flex:1, padding:"7px 10px", border:`1.5px solid ${BORDER}`, borderRadius:"2px", fontSize:"12px", ...bodyF, color:DARK, background:"#fff", outline:"none" }}/>
        <Btn variant="ghost" small onClick={add}>Add</Btn>
      </div>
      <div style={{ display:"flex", flexWrap:"wrap", gap:"5px" }}>
        {value.map(v=>(
          <span key={v} style={{ ...mono, fontSize:"10px", background:"#f0ece6", color:DARK, padding:"3px 8px", borderRadius:"2px", display:"flex", alignItems:"center", gap:"5px" }}>
            {v}
            <span onClick={()=>onChange(value.filter(x=>x!==v))} style={{ cursor:"pointer", color:MUTED, fontSize:"12px", lineHeight:1 }}>×</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function SuggestionChips({ items, onSelect, labelKey="name" }) {
  return (
    <div style={{ display:"flex", flexWrap:"wrap", gap:"6px", marginBottom:"16px" }}>
      {items.map(s=>(
        <button key={s[labelKey]} onClick={()=>onSelect(s)}
          style={{ padding:"5px 12px", borderRadius:"2px", ...mono, fontSize:"10px", letterSpacing:"0.06em", cursor:"pointer", background:"#fff8f2", color:ACCENT, border:`1px solid ${ACCENT}` }}>
          {s[labelKey]}
        </button>
      ))}
    </div>
  );
}

function StatusBadge({ status }) {
  const c = STATUS_COLORS[status] || STATUS_COLORS.pending;
  return <span style={{ ...mono, fontSize:"9px", letterSpacing:"0.1em", textTransform:"uppercase", padding:"3px 8px", borderRadius:"2px", background:c.bg, color:c.text, fontWeight:600 }}>{status}</span>;
}

function ErrBanner({ msg }) {
  if (!msg) return null;
  return <div style={{ background:"#fff0f0", border:"1px solid #ffc9c0", borderRadius:"2px", padding:"8px 14px", marginBottom:"14px", ...mono, fontSize:"11px", color:"#c0392b" }}>{msg}</div>;
}

function Skeleton({ w="100%", h="14px", mb="6px" }) {
  return <div style={{ width:w, height:h, background:"#ede8e1", borderRadius:"2px", marginBottom:mb, animation:"pulse 1.4s ease infinite" }}/>;
}

// ── Type-specific config forms ────────────────────────────────────────────────

function ConfigForm({ sourceType, config, setConfig }) {
  const set = (k, v) => setConfig(c => ({ ...c, [k]: v }));

  if (sourceType === "reddit") return (
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 12px" }}>
      <div style={{ gridColumn:"1/-1" }}><Inp label="Subreddit" value={config.subreddit||""} onChange={v=>set("subreddit",v)} placeholder="productivity" help="Without r/ prefix"/></div>
      <Sel label="Sort by" value={config.sort||"top"} onChange={v=>set("sort",v)} options={["top","hot","new","rising"]}/>
      <Sel label="Time filter" value={config.time_filter||"week"} onChange={v=>set("time_filter",v)} options={["day","week","month","year","all"]}/>
      <Inp label="Min score" value={String(config.min_score||200)} onChange={v=>set("min_score",parseInt(v)||0)} placeholder="200"/>
      <Inp label="Post limit" value={String(config.limit||50)} onChange={v=>set("limit",parseInt(v)||50)} placeholder="50"/>
      <Toggle label="Include top comments" checked={!!config.include_comments} onChange={v=>set("include_comments",v)}/>
      {config.include_comments && <Inp label="Max comments per post" value={String(config.max_comments_per_post||5)} onChange={v=>set("max_comments_per_post",parseInt(v)||5)} placeholder="5"/>}
    </div>
  );

  if (sourceType === "youtube") return (
    <div>
      <Inp label="Channel ID" value={config.channel_id||""} onChange={v=>set("channel_id",v)} placeholder="UCxxxxxxxxxxxxxxxxxxxxxx" help="Find in channel page URL or 'About' section"/>
      <Inp label="Channel name (display)" value={config.channel_name||""} onChange={v=>set("channel_name",v)} placeholder="Ali Abdaal"/>
      <Inp label="Max videos" value={String(config.max_videos||5)} onChange={v=>set("max_videos",parseInt(v)||5)} placeholder="5"/>
      <Inp label="Language" value={config.language||"en"} onChange={v=>set("language",v)} placeholder="en"/>
    </div>
  );

  if (sourceType === "book") return (
    <div>
      <Inp label="File path (server-side)" value={config.file_path||""} onChange={v=>set("file_path",v)} placeholder="/uploads/books/atomic_habits.epub" help="Upload the file to your server first, then paste the path"/>
      <Sel label="Format" value={config.format||"epub"} onChange={v=>set("format",v)} options={["epub","pdf"]}/>
      <Inp label="Book title" value={config.title||""} onChange={v=>set("title",v)} placeholder="Atomic Habits"/>
      <Inp label="Author" value={config.author||""} onChange={v=>set("author",v)} placeholder="James Clear"/>
    </div>
  );

  if (sourceType === "rss") return (
    <div>
      <Inp label="Feed URL" value={config.url||""} onChange={v=>set("url",v)} placeholder="https://jamesclear.com/feed" help="RSS or Atom feed URL"/>
      <Inp label="Max items" value={String(config.max_items||20)} onChange={v=>set("max_items",parseInt(v)||20)} placeholder="20"/>
      <Inp label="Only posts from last N days (0 = all)" value={String(config.since_days||30)} onChange={v=>set("since_days",parseInt(v)||0)} placeholder="30"/>
      <Inp label="Min content words" value={String(config.min_content_words||50)} onChange={v=>set("min_content_words",parseInt(v)||50)} placeholder="50"/>
    </div>
  );

  if (sourceType === "instagram") return (
    <div>
      <Inp label="Profile username" value={config.profile||""} onChange={v=>set("profile",v)} placeholder="hubermanlab" help="Without @ prefix — scrapes recent reels from this profile"/>
      <Inp label="Max reels" value={String(config.max_reels||5)} onChange={v=>set("max_reels",parseInt(v)||5)} placeholder="5"/>
      <TagInput label="Individual reel URLs (optional)" value={config.urls||[]} onChange={v=>set("urls",v)} placeholder="https://www.instagram.com/reel/..."/>
      <Inp label="Cookies file path (if login required)" value={config.cookies_file||""} onChange={v=>set("cookies_file",v)} placeholder="/uploads/instagram_cookies.txt" help="Export cookies.txt from browser using a cookie extension"/>
    </div>
  );

  if (sourceType === "podcast") return (
    <div>
      <Inp label="Podcast RSS feed URL" value={config.rss_url||""} onChange={v=>set("rss_url",v)} placeholder="https://feeds.megaphone.fm/hubermanlab"/>
      <Inp label="Max episodes" value={String(config.max_episodes||5)} onChange={v=>set("max_episodes",parseInt(v)||5)} placeholder="5"/>
      <Sel label="Mode" value={config.mode||"show_notes"} onChange={v=>set("mode",v)}
        options={[{value:"show_notes",label:"Show notes only (fast)"},{value:"transcribe",label:"Full transcription (slow, needs Whisper)"},{value:"both",label:"Both"}]}/>
      <Inp label="Min show notes words" value={String(config.min_notes_words||100)} onChange={v=>set("min_notes_words",parseInt(v)||100)} placeholder="100"/>
      {(config.mode==="transcribe"||config.mode==="both") && (
        <Sel label="Whisper model" value={config.whisper_model||"tiny"} onChange={v=>set("whisper_model",v)}
          options={[{value:"tiny",label:"tiny (fastest, ~39MB)"},{value:"base",label:"base (better quality, ~74MB)"},{value:"small",label:"small (best quality, ~244MB)"}]}/>
      )}
    </div>
  );

  if (sourceType === "twitter") return (
    <div>
      <Sel label="Mode" value={config.mode||"accounts"} onChange={v=>set("mode",v)}
        options={[{value:"accounts",label:"Scrape accounts"},{value:"urls",label:"Specific thread URLs"}]}/>
      {config.mode!=="urls" && (
        <TagInput label="Twitter/X accounts" value={config.accounts||[]} onChange={v=>set("accounts",v)} placeholder="naval (without @)"/>
      )}
      {config.mode==="urls" && (
        <TagInput label="Thread URLs" value={config.urls||[]} onChange={v=>set("urls",v)} placeholder="https://x.com/user/status/..."/>
      )}
      <Inp label="Max tweets per account" value={String(config.max_tweets||10)} onChange={v=>set("max_tweets",parseInt(v)||10)} placeholder="10"/>
      <Inp label="Min tweet length (chars)" value={String(config.min_length||80)} onChange={v=>set("min_length",parseInt(v)||80)} placeholder="80"/>
      <Inp label="Nitter instance (optional)" value={config.nitter_instance||""} onChange={v=>set("nitter_instance",v)} placeholder="https://nitter.net" help="Leave blank to auto-detect a working instance"/>
    </div>
  );

  if (sourceType === "substack") return (
    <div>
      <Inp label="Publication slug" value={config.publication||""} onChange={v=>set("publication",v)} placeholder="jamesclear" help="The subdomain on substack.com"/>
      <Inp label="Custom domain (if not on substack.com)" value={config.custom_domain||""} onChange={v=>set("custom_domain",v)} placeholder="fs.blog"/>
      <Inp label="Max posts" value={String(config.max_posts||10)} onChange={v=>set("max_posts",parseInt(v)||10)} placeholder="10"/>
      <Inp label="Only posts from last N days" value={String(config.since_days||60)} onChange={v=>set("since_days",parseInt(v)||60)} placeholder="60"/>
      <Toggle label="Fetch full post content (slower but more text)" checked={!!config.full_content} onChange={v=>set("full_content",v)}/>
    </div>
  );

  if (sourceType === "hn") return (
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 12px" }}>
      <div style={{ gridColumn:"1/-1" }}>
        <Sel label="Content type" value={config.type||"top"} onChange={v=>set("type",v)}
          options={[{value:"top",label:"Top stories"},{value:"ask_hn",label:"Ask HN"},{value:"show_hn",label:"Show HN"},{value:"search",label:"Search query"}]}/>
      </div>
      {config.type==="search" && (
        <div style={{ gridColumn:"1/-1" }}>
          <Inp label="Search query" value={config.search_query||""} onChange={v=>set("search_query",v)} placeholder="productivity tip"/>
        </div>
      )}
      <Inp label="Min points" value={String(config.min_points||100)} onChange={v=>set("min_points",parseInt(v)||100)} placeholder="100"/>
      <Inp label="Limit" value={String(config.limit||30)} onChange={v=>set("limit",parseInt(v)||30)} placeholder="30"/>
      <Toggle label="Include top comments" checked={!!config.include_comments} onChange={v=>set("include_comments",v)}/>
      {config.include_comments && <>
        <Inp label="Min comment points" value={String(config.min_comment_points||20)} onChange={v=>set("min_comment_points",parseInt(v)||20)} placeholder="20"/>
        <Inp label="Max comments per story" value={String(config.max_comments_per_story||5)} onChange={v=>set("max_comments_per_story",parseInt(v)||5)} placeholder="5"/>
      </>}
    </div>
  );

  if (sourceType === "wikipedia") return (
    <div>
      <Sel label="Mode" value={config.mode||"did_you_know"} onChange={v=>set("mode",v)}
        options={[{value:"did_you_know",label:"Did You Know (pre-chunked facts)"},{value:"featured",label:"Featured articles"},{value:"category",label:"By category"},{value:"articles",label:"Specific articles"}]}/>
      {config.mode==="category" && (
        <TagInput label="Categories" value={config.categories||[]} onChange={v=>set("categories",v)} placeholder="Health (Enter to add)"/>
      )}
      {config.mode==="articles" && (
        <TagInput label="Article titles" value={config.articles||[]} onChange={v=>set("articles",v)} placeholder="Sleep (Enter to add)"/>
      )}
      <Inp label="Max items" value={String(config.max_items||20)} onChange={v=>set("max_items",parseInt(v)||20)} placeholder="20"/>
      <Inp label="Chunk size (words)" value={String(config.chunk_words||150)} onChange={v=>set("chunk_words",parseInt(v)||150)} placeholder="150" help="How many words per text chunk sent to Claude"/>
    </div>
  );

  return <div style={{ ...mono, fontSize:"11px", color:MUTED }}>No config needed for this source type.</div>;
}

// ── Sources list ──────────────────────────────────────────────────────────────

function SourcesList({ onAdd, showToast }) {
  const [sources, setSources] = useState([]);
  const [jobs,    setJobs]    = useState({});
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState({});
  const [err,     setErr]     = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [srcs, allJobs] = await Promise.all([ingestApi.listSources(), ingestApi.listJobs()]);
      setSources(srcs);
      const bySource = {};
      allJobs.forEach(j => { if (!bySource[j.source_id] || j.id > bySource[j.source_id].id) bySource[j.source_id] = j; });
      setJobs(bySource);
    } catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const triggerRun = async (source) => {
    setRunning(r => ({ ...r, [source.id]: true }));
    try {
      await ingestApi.runSource(source.id);
      showToast(`Job started for "${source.name}"`);
      setTimeout(load, 1500);
    } catch (e) { showToast(`Error: ${e.message}`); }
    finally { setRunning(r => ({ ...r, [source.id]: false })); }
  };

  const toggleEnabled = async (source) => {
    try {
      await ingestApi.updateSource(source.id, { ...source, enabled: !source.enabled });
      setSources(prev => prev.map(s => s.id === source.id ? { ...s, enabled: !s.enabled } : s));
    } catch (e) { showToast(`Error: ${e.message}`); }
  };

  const deleteSource = async (source) => {
    if (!confirm(`Delete "${source.name}"?`)) return;
    try {
      await ingestApi.deleteSource(source.id);
      setSources(prev => prev.filter(s => s.id !== source.id));
      showToast("Source deleted");
    } catch (e) { showToast(`Error: ${e.message}`); }
  };

  if (loading) return (
    <div style={{ border:`1px solid ${BORDER}`, borderRadius:"2px", overflow:"hidden" }}>
      {[1,2,3].map(i=><div key={i} style={{ padding:"16px 20px", borderBottom:`1px solid ${BORDER}`, background:"#fff" }}><Skeleton w="200px" mb="8px"/><Skeleton w="120px" h="10px" mb="0"/></div>)}
    </div>
  );

  return (
    <div>
      <ErrBanner msg={err}/>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:"16px" }}>
        <span style={{ ...mono, fontSize:"11px", color:MUTED }}>{sources.length} source{sources.length!==1?"s":""}</span>
        <Btn variant="accent" small onClick={onAdd}>+ Add source</Btn>
      </div>
      {sources.length === 0 ? (
        <div style={{ textAlign:"center", padding:"60px 0", border:`1.5px dashed ${BORDER}`, borderRadius:"2px" }}>
          <div style={{ ...serif, fontSize:"18px", color:"#bbb", fontStyle:"italic", marginBottom:"10px" }}>No sources yet</div>
          <Btn variant="ghost" small onClick={onAdd}>Add your first source →</Btn>
        </div>
      ) : (
        <div style={{ border:`1px solid ${BORDER}`, borderRadius:"2px", overflow:"hidden" }}>
          {sources.map((s, i) => {
            const lj = jobs[s.id];
            return (
              <div key={s.id} style={{ display:"flex", alignItems:"center", gap:"16px", padding:"14px 20px", borderBottom:i<sources.length-1?`1px solid ${BORDER}`:"none", background:s.enabled?"#fff":"#fafafa", opacity:s.enabled?1:0.65 }}>
                <div style={{ fontSize:"18px", flexShrink:0 }}>{SOURCE_TYPE_ICONS[s.source_type]||"•"}</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", gap:"8px", alignItems:"center", marginBottom:"3px" }}>
                    <span style={{ ...serif, fontSize:"14px", fontWeight:700, color:DARK }}>{s.name}</span>
                    <span style={{ ...mono, fontSize:"9px", color:MUTED, letterSpacing:"0.06em" }}>{SOURCE_TYPE_LABELS[s.source_type]}</span>
                    {!s.enabled && <span style={{ ...mono, fontSize:"9px", color:"#bbb" }}>PAUSED</span>}
                  </div>
                  <div style={{ display:"flex", gap:"12px", alignItems:"center", flexWrap:"wrap" }}>
                    <span style={{ ...mono, fontSize:"10px", color:MUTED }}>{s.schedule}</span>
                    {s.topics?.length > 0 && <span style={{ ...mono, fontSize:"10px", color:MUTED }}>{s.topics.join(", ")}</span>}
                    {lj && (
                      <span style={{ display:"flex", gap:"6px", alignItems:"center" }}>
                        <StatusBadge status={lj.status}/>
                        {lj.status==="done" && <span style={{ ...mono, fontSize:"10px", color:MUTED }}>{lj.tidbits_created} tidbits · {lj.finished_at?new Date(lj.finished_at).toLocaleDateString():""}</span>}
                        {lj.status==="failed" && <span style={{ ...mono, fontSize:"10px", color:"#c0392b" }} title={lj.error_log}>see error ⓘ</span>}
                        {lj.status==="running" && <span style={{ ...mono, fontSize:"10px", color:"#8a5000" }}>running…</span>}
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ display:"flex", gap:"6px", flexShrink:0 }}>
                  <Btn variant="success" small loading={running[s.id]} onClick={()=>triggerRun(s)}>▶ Run</Btn>
                  <Btn variant="ghost"   small onClick={()=>toggleEnabled(s)}>{s.enabled?"Pause":"Resume"}</Btn>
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

function JobsList() {
  const [jobs,        setJobs]       = useState([]);
  const [sourcesById, setSourcesById] = useState({});
  const [loading,     setLoading]    = useState(true);
  const [expanded,    setExpanded]   = useState(null);

  useEffect(() => {
    Promise.all([ingestApi.listJobs(), ingestApi.listSources()])
      .then(([j, s]) => {
        setJobs(j);
        setSourcesById(Object.fromEntries(s.map(src => [src.id, src])));
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ ...mono, fontSize:"12px", color:"#bbb", padding:"24px 0" }}>Loading…</div>;
  if (jobs.length === 0) return <div style={{ textAlign:"center", padding:"60px 0", ...mono, fontSize:"12px", color:"#bbb" }}>No jobs run yet.</div>;

  return (
    <div style={{ border:`1px solid ${BORDER}`, borderRadius:"2px", overflow:"hidden" }}>
      <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr 60px 60px 70px 60px", gap:"12px", padding:"10px 20px", background:"#f5f2ef", borderBottom:`1px solid ${BORDER}` }}>
        {["Source","Status","Raw","Kept","Tidbits",""].map(h=><div key={h} style={{ ...mono, fontSize:"9px", letterSpacing:"0.12em", textTransform:"uppercase", color:MUTED }}>{h}</div>)}
      </div>
      {jobs.map((j,i) => (
        <div key={j.id}>
          <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr 60px 60px 70px 60px", gap:"12px", padding:"12px 20px", borderBottom:i<jobs.length-1?`1px solid ${BORDER}`:"none", background:"#fff", alignItems:"center" }}>
            <div>
              <div style={{ ...serif, fontSize:"13px", fontWeight:700, color:DARK }}>{j.source_name||`Source #${j.source_id}`}</div>
              <div style={{ ...mono, fontSize:"10px", color:MUTED }}>{j.created_at?new Date(j.created_at).toLocaleString():""}</div>
            </div>
            <StatusBadge status={j.status}/>
            <span style={{ ...mono, fontSize:"12px" }}>{j.candidates_raw}</span>
            <span style={{ ...mono, fontSize:"12px" }}>{j.candidates_kept}</span>
            <span style={{ ...mono, fontSize:"12px", color:j.tidbits_created>0?"#2a6b2a":DARK, fontWeight:j.tidbits_created>0?700:400 }}>{j.tidbits_created}</span>
            <div style={{ display:"flex", gap:"4px" }}>
              {j.status==="done" && <Btn variant="ghost" small onClick={()=>setExpanded(expanded===j.id?null:j.id)}>{expanded===j.id?"▲":"▼"}</Btn>}
              {j.status==="failed" && <span title={j.error_log} style={{ ...mono, fontSize:"11px", color:"#c0392b", cursor:"help" }}>ⓘ</span>}
            </div>
          </div>
          {expanded===j.id && <CandidateDrawer jobId={j.id} sourceTopics={sourcesById[j.source_id]?.topics ?? []}/>}
        </div>
      ))}
    </div>
  );
}

function ActionabilityBadge({ score }) {
  const pct = Math.round(score * 100);
  const color = pct >= 70 ? "#2a6b2a" : pct >= 45 ? "#8a5000" : "#c0392b";
  const bg    = pct >= 70 ? "#e8f4e8"  : pct >= 45 ? "#fef3e2"  : "#fff0f0";
  return (
    <span title="Compromise actionability score" style={{ ...mono, fontSize:"9px", letterSpacing:"0.06em", padding:"2px 7px", borderRadius:"2px", background:bg, color, flexShrink:0 }}>
      ⚡ {pct}
    </span>
  );
}

function TopicSuggestions({ text, sourceTopics = [] }) {
  const suggested = suggestTopics(text);
  if (!suggested.length) return null;
  return (
    <div style={{ display:"flex", flexWrap:"wrap", gap:"4px", marginTop:"6px" }}>
      {suggested.map(t => {
        const matched = sourceTopics.includes(t);
        return (
          <span key={t} title={matched ? "Matches source topics" : "Not in source topics"} style={{ ...mono, fontSize:"9px", letterSpacing:"0.06em", padding:"2px 6px", borderRadius:"2px", background: matched ? "#e8f4e8" : "#fff8f0", color: matched ? "#2a6b2a" : ACCENT, border: `1px solid ${matched ? "#b8ddb8" : "#e8c490"}` }}>
            {t}
          </span>
        );
      })}
    </div>
  );
}

function CandidateDrawer({ jobId, sourceTopics = [] }) {
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    ingestApi.listCandidates(jobId).then(setCandidates).catch(console.error).finally(()=>setLoading(false));
  }, [jobId]);
  return (
    <div style={{ background:"#f9f6f3", borderTop:`1px solid ${BORDER}`, padding:"16px 20px" }}>
      <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"10px" }}>Candidates ({candidates.length})</div>
      {loading && <Skeleton mb="8px"/>}
      {candidates.map(c=>(
        <div key={c.id} style={{ padding:"8px 10px", background:"#fff", border:`1px solid ${BORDER}`, borderRadius:"2px", marginBottom:"5px" }}>
          <div style={{ display:"flex", gap:"10px", alignItems:"flex-start" }}>
            <span style={{ ...mono, fontSize:"9px", textTransform:"uppercase", padding:"2px 7px", borderRadius:"2px", flexShrink:0, marginTop:"2px", background:c.status==="processed"?"#e8f4e8":c.status==="skipped"?"#f5f5f5":"#fef3e2", color:c.status==="processed"?"#2a6b2a":c.status==="skipped"?"#888":"#8a5000" }}>{c.status}</span>
            <div style={{ flex:1, ...bodyF, fontSize:"12px", color:MUTED, lineHeight:1.5 }}>{c.raw_text}</div>
            <div style={{ display:"flex", flexDirection:"column", gap:"4px", alignItems:"flex-end", flexShrink:0 }}>
              {c.tidbit_id && <span style={{ ...mono, fontSize:"9px", color:ACCENT }}>→ #{c.tidbit_id}</span>}
              {FEATURES.NLP_ACTIONABILITY && <ActionabilityBadge score={scoreActionability(c.raw_text)}/>}
            </div>
          </div>
          {FEATURES.NLP_TOPIC_SUGGEST && (
            <TopicSuggestions text={c.raw_text} sourceTopics={sourceTopics}/>
          )}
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

  const switchType = t => { setSourceType(t); setConfig({ ...DEFAULT_CONFIGS[t] }); };
  const toggleTopic = t => setTopics(p => p.includes(t) ? p.filter(x=>x!==t) : [...p,t]);

  // Suggestion handlers
  const useSuggestedSubreddit = s => { setName(s.name); switchType("reddit"); setTopics(s.topics); setConfig({ ...DEFAULT_CONFIGS.reddit, subreddit: s.name.replace("r/","") }); };
  const useSuggestedPodcast   = s => { setName(s.name); switchType("podcast"); setTopics(s.topics); setConfig({ ...DEFAULT_CONFIGS.podcast, rss_url: s.rss }); };
  const useSuggestedSubstack  = s => { setName(s.name); switchType("substack"); setTopics(s.topics); setConfig({ ...DEFAULT_CONFIGS.substack, publication: s.publication||"", custom_domain: s.custom_domain||"" }); };
  const useSuggestedTwitter   = s => { setName(s.name); switchType("twitter"); setTopics(s.topics); setConfig({ ...DEFAULT_CONFIGS.twitter, accounts: s.accounts }); };
  const useSuggestedWikipedia = s => { setName(s.name); switchType("wikipedia"); setTopics(s.topics||[]); setConfig({ ...DEFAULT_CONFIGS.wikipedia, mode: s.mode, categories: s.categories||[], articles: s.articles||[] }); };

  const SUGGESTIONS = {
    reddit:    { items: SUGGESTED_SUBREDDITS, onSelect: useSuggestedSubreddit,  label: "Quick-add subreddits" },
    podcast:   { items: SUGGESTED_PODCASTS,   onSelect: useSuggestedPodcast,    label: "Suggested podcasts" },
    substack:  { items: SUGGESTED_SUBSTACKS,  onSelect: useSuggestedSubstack,   label: "Suggested Substacks" },
    twitter:   { items: SUGGESTED_TWITTER,    onSelect: useSuggestedTwitter,    label: "Suggested accounts" },
    wikipedia: { items: SUGGESTED_WIKIPEDIA,  onSelect: useSuggestedWikipedia,  label: "Suggested sources" },
  };

  const suggestions = SUGGESTIONS[sourceType];

  const save = async () => {
    if (!name.trim()) { setErr("Name is required"); return; }
    setLoading(true); setErr("");
    try {
      await ingestApi.createSource({ name, source_type: sourceType, config, topics, schedule, enabled: true });
      showToast(`"${name}" added ✓`);
      onSaved();
    } catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ maxWidth:"660px" }}>
      <ErrBanner msg={err}/>

      {/* Type selector */}
      <div style={{ marginBottom:"20px" }}>
        <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"10px" }}>Source type</div>
        <div style={{ display:"flex", flexWrap:"wrap", gap:"8px" }}>
          {SOURCE_TYPES.map(t=>(
            <button key={t} onClick={()=>switchType(t)} style={{ padding:"8px 14px", borderRadius:"2px", ...mono, fontSize:"11px", letterSpacing:"0.06em", cursor:"pointer", background:sourceType===t?DARK:"transparent", color:sourceType===t?CREAM:MUTED, border:`1.5px solid ${sourceType===t?DARK:BORDER}`, transition:"all 0.15s", display:"flex", gap:"6px", alignItems:"center" }}>
              <span>{SOURCE_TYPE_ICONS[t]}</span>
              <span>{SOURCE_TYPE_LABELS[t]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Suggestions */}
      {suggestions && (
        <div style={{ marginBottom:"18px" }}>
          <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"8px" }}>{suggestions.label}</div>
          <SuggestionChips items={suggestions.items} onSelect={suggestions.onSelect}/>
        </div>
      )}

      {/* Name */}
      <Inp label="Display name" value={name} onChange={setName} placeholder="e.g. r/productivity"/>

      {/* Type-specific config */}
      <div style={{ marginBottom:"16px" }}>
        <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"10px" }}>Configuration</div>
        <ConfigForm sourceType={sourceType} config={config} setConfig={setConfig}/>
      </div>

      {/* Topics */}
      <div style={{ marginBottom:"16px" }}>
        <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"8px" }}>Default topics</div>
        <div style={{ display:"flex", flexWrap:"wrap", gap:"6px" }}>
          {ALL_TOPICS.map(t=>{
            const on = topics.includes(t);
            return <button key={t} onClick={()=>toggleTopic(t)} style={{ padding:"6px 12px", borderRadius:"2px", ...mono, fontSize:"10px", letterSpacing:"0.06em", cursor:"pointer", background:on?DARK:"transparent", color:on?CREAM:MUTED, border:`1.5px solid ${on?DARK:BORDER}`, transition:"all 0.15s" }}>{t}</button>;
          })}
        </div>
      </div>

      {/* Schedule */}
      <Sel label="Schedule" value={schedule} onChange={setSchedule}
        options={[{value:"daily",label:"Daily"},{value:"weekly",label:"Weekly (recommended)"},{value:"manual",label:"Manual only"}]}/>

      <div style={{ display:"flex", gap:"10px", marginTop:"8px" }}>
        <Btn variant="accent" onClick={save} loading={loading}>Save source</Btn>
        <Btn variant="ghost"  onClick={onSaved}>Cancel</Btn>
      </div>
    </div>
  );
}

// ── Root ──────────────────────────────────────────────────────────────────────

export default function AdminIngest({ showToast }) {
  const [tab, setTab] = useState("sources");
  const tabStyle = active => ({ ...mono, fontSize:"11px", letterSpacing:"0.1em", textTransform:"uppercase", padding:"8px 18px", cursor:"pointer", background:active?DARK:"transparent", color:active?CREAM:MUTED, border:`1px solid ${active?DARK:BORDER}`, borderRadius:"2px", transition:"all 0.15s" });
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
      {tab==="jobs"    && <JobsList/>}
      {tab==="add"     && <AddSourceForm onSaved={()=>setTab("sources")} showToast={showToast}/>}
    </div>
  );
}
