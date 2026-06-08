import { useState, useEffect, useRef, useCallback } from "react";
import { auth, users, feed as feedApi, tidbits as tidbitApi, ai as aiApi, payments } from "./lib/api.js";
import AdminIngest from "./AdminIngest.jsx";
import { parseText, extractNouns } from "./lib/nlp.js";
import { FEATURES } from "./lib/features.js";

// ─── Constants ────────────────────────────────────────────────────────────────

const ACCENT = "#c97b2a";
const DARK   = "#1a1714";
const CREAM  = "#faf8f5";
const BORDER = "#e8e2d9";
const MUTED  = "#7a7470";

const ALL_TOPICS = ["Health","Home","Productivity","Finance","Relationships","Food","Sleep","Focus","Cooking"];

const TYPE_META = {
  "How-To":        { bg: "#e8f4e8", text: "#2a6b2a" },
  "Habit":         { bg: "#fef3e2", text: "#8a5000" },
  "Mindset Shift": { bg: "#f0eaf8", text: "#5a3a8a" },
  "Fact":          { bg: "#e2eef8", text: "#1a4f7a" },
};

const PLANS = [
  { id:"free",  name:"Free",  price:"$0",     period:"",    daily:1,   features:["1 tidbit / day","No topic filtering","Web access"], highlight:false },
  { id:"spark", name:"Spark", price:"$4.99",  period:"/mo", daily:5,   features:["5 tidbits / day","Choose 3 interest topics","Save favorites"], highlight:false },
  { id:"flow",  name:"Flow",  price:"$9.99",  period:"/mo", daily:999, features:["Unlimited tidbits","Full topic control","\u201cDone it\u201d tracking","Feed personalization"], highlight:true },
  { id:"deep",  name:"Deep",  price:"$19.99", period:"/mo", daily:999, features:["Everything in Flow","Weekly themed digests","Early access","Priority support"], highlight:false },
];

// Offline seed — shown on landing and as fallback when API is unreachable
const SAMPLE_TIDBITS = [
  { id:1, topic:"Home",         type:"How-To",        title:"Hang shirts without stretching the collar",        body:"Fold the shirt in half vertically, then drape it over the hanger bar. The collar never touches the hanger. Works for every knit fabric." },
  { id:2, topic:"Health",       type:"Habit",         title:"Drink water before you decide you're hungry",      body:"The hypothalamus regulates both hunger and thirst. When you feel a sudden urge to snack, drink a full glass first and wait 10 minutes. Most of the time, it passes." },
  { id:3, topic:"Productivity", type:"Mindset Shift", title:"Two-minute rule for tiny tasks",                   body:"If completing something takes less than 2 minutes, do it immediately rather than scheduling it. The mental overhead of tracking the task costs more than just doing it." },
  { id:4, topic:"Finance",      type:"Fact",          title:"Set savings to transfer the day after payday",     body:"Willpower is finite. Automating savings to move 24 hours after your paycheck lands means you never consciously give up the money — it was never in your spending account." },
  { id:5, topic:"Relationships",type:"How-To",        title:"End arguments faster with one question",           body:"Ask: 'What would make you feel heard right now?' It shifts from debate mode to listening mode instantly. Most conflicts aren't about the surface issue." },
  { id:6, topic:"Food",         type:"How-To",        title:"Revive stale bread in 5 minutes",                  body:"Run the loaf under cold water briefly, then bake at 350°F for 5–8 minutes. The steam rehydrates the crumb. Works on baguettes, sourdough, rolls." },
];

// ─── Style helpers ────────────────────────────────────────────────────────────

const mono  = { fontFamily:"'DM Mono', monospace" };
const serif = { fontFamily:"'Playfair Display', serif" };
const bodyF = { fontFamily:"'Lora', serif" };

// ─── Hooks ────────────────────────────────────────────────────────────────────

function useFadeIn(delay = 0, deps = []) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.opacity = "0";
    el.style.transform = "translateY(16px)";
    el.style.transition = `opacity 0.5s ease ${delay}ms, transform 0.5s ease ${delay}ms`;
    const t = setTimeout(() => { el.style.opacity = "1"; el.style.transform = "translateY(0)"; }, 80);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

// ─── UI Atoms ─────────────────────────────────────────────────────────────────

function Btn({ children, variant="primary", onClick, style={}, disabled=false, small=false, loading=false }) {
  const base = {
    border:"none", borderRadius:"2px", cursor: disabled||loading ? "not-allowed" : "pointer",
    ...mono, letterSpacing:"0.06em", fontSize: small?"11px":"12px", fontWeight:500,
    padding: small?"6px 14px":"10px 22px",
    opacity: disabled||loading ? 0.6 : 1, transition:"filter 0.15s",
  };
  const variants = {
    primary: { background:DARK,          color:CREAM },
    accent:  { background:ACCENT,        color:"#fff" },
    ghost:   { background:"transparent", color:MUTED,     border:`1.5px solid ${BORDER}` },
    danger:  { background:"transparent", color:"#c0392b", border:"1.5px solid #f5c6c6" },
  };
  return (
    <button onClick={onClick} disabled={disabled||loading}
      style={{ ...base, ...variants[variant], ...style }}
      onMouseEnter={e => { if (!disabled&&!loading) e.currentTarget.style.filter="brightness(0.88)"; }}
      onMouseLeave={e => { e.currentTarget.style.filter=""; }}
    >
      {loading ? "..." : children}
    </button>
  );
}

function Tag({ topic, type }) {
  const m = TYPE_META[type] || { bg:"#f0f0f0", text:"#555" };
  return (
    <div style={{ display:"flex", gap:"8px", alignItems:"center" }}>
      <span style={{ ...mono, fontSize:"10px", letterSpacing:"0.12em", textTransform:"uppercase", color:"#aaa" }}>{topic}</span>
      <span style={{ color:"#ccc", fontSize:"10px" }}>·</span>
      <span style={{ ...mono, fontSize:"10px", letterSpacing:"0.08em", textTransform:"uppercase", padding:"2px 8px", borderRadius:"2px", background:m.bg, color:m.text, fontWeight:600 }}>{type}</span>
    </div>
  );
}

function Toast({ msg }) {
  if (!msg) return null;
  return (
    <div style={{ position:"fixed", top:"24px", left:"50%", transform:"translateX(-50%)", background:DARK, color:CREAM, padding:"10px 24px", borderRadius:"2px", fontSize:"13px", ...mono, letterSpacing:"0.06em", zIndex:9999, animation:"fadeSlide 0.25s ease", whiteSpace:"nowrap" }}>
      {msg}
    </div>
  );
}

function Skeleton({ w="100%", h="16px", mb="8px" }) {
  return <div style={{ width:w, height:h, background:"#ede8e1", borderRadius:"2px", marginBottom:mb, animation:"pulse 1.4s ease infinite" }} />;
}

function ErrBanner({ msg, onDismiss }) {
  if (!msg) return null;
  return (
    <div style={{ background:"#fff2f0", border:"1px solid #ffc9c0", borderRadius:"2px", padding:"10px 16px", marginBottom:"16px", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
      <span style={{ ...mono, fontSize:"11px", color:"#c0392b", letterSpacing:"0.04em" }}>{msg}</span>
      {onDismiss && <button onClick={onDismiss} style={{ background:"none", border:"none", color:"#c0392b", cursor:"pointer", fontSize:"16px", lineHeight:1 }}>×</button>}
    </div>
  );
}

function Input({ label, value, onChange, placeholder, type="text", multiline=false, error }) {
  const s = { width:"100%", padding:"10px 14px", border:`1.5px solid ${error?"#f5a0a0":BORDER}`, borderRadius:"2px", fontSize:"14px", ...bodyF, color:DARK, background:"#fff", outline:"none", resize: multiline?"vertical":"none", boxSizing:"border-box" };
  return (
    <div style={{ marginBottom:"16px" }}>
      {label && <label style={{ display:"block", ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"6px" }}>{label}</label>}
      {multiline
        ? <textarea rows={4} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} style={s}/>
        : <input type={type} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} style={s}/>}
      {error && <div style={{ ...mono, fontSize:"10px", color:"#c0392b", marginTop:"4px" }}>{error}</div>}
    </div>
  );
}

function Select({ label, value, onChange, options }) {
  return (
    <div style={{ marginBottom:"16px" }}>
      {label && <label style={{ display:"block", ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"6px" }}>{label}</label>}
      <select value={value} onChange={e=>onChange(e.target.value)} style={{ width:"100%", padding:"10px 14px", border:`1.5px solid ${BORDER}`, borderRadius:"2px", fontSize:"14px", ...bodyF, color:DARK, background:"#fff", outline:"none", appearance:"none", boxSizing:"border-box" }}>
        {options.map(o=><option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

// ─── Nav ──────────────────────────────────────────────────────────────────────

function Nav({ view, setView, user, onLogout }) {
  return (
    <nav style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"18px 40px", borderBottom:`1px solid ${BORDER}`, background:CREAM, position:"sticky", top:0, zIndex:200 }}>
      <div onClick={()=>setView("landing")} style={{ ...serif, fontSize:"20px", fontWeight:900, letterSpacing:"-0.02em", cursor:"pointer" }}>
        smaller things<span style={{ color:ACCENT }}>.</span>
      </div>
      <div style={{ display:"flex", gap:"12px", alignItems:"center" }}>
        {user ? (
          <>
            <span style={{ ...mono, fontSize:"11px", color:"#aaa", letterSpacing:"0.06em" }}>{user.email}</span>
            {user.is_admin && <Btn variant="ghost" small onClick={()=>setView("admin")}>Admin</Btn>}
            <Btn variant="ghost" small onClick={()=>setView("feed")}>Feed</Btn>
            <Btn variant="ghost" small onClick={onLogout}>Sign out</Btn>
          </>
        ) : (
          <>
            <Btn variant="ghost" small onClick={()=>setView("login")}>Sign in</Btn>
            <Btn variant="accent" small onClick={()=>setView("feed")}>Try it free →</Btn>
          </>
        )}
      </div>
    </nav>
  );
}

// ─── Landing ──────────────────────────────────────────────────────────────────

function Landing({ setView }) {
  const h1Ref   = useFadeIn(0,   []);
  const subRef  = useFadeIn(140, []);
  const sampRef = useFadeIn(260, []);
  const pricRef = useFadeIn(380, []);

  return (
    <div>
      <div style={{ maxWidth:"900px", margin:"0 auto", padding:"80px 40px 56px" }}>
        <div ref={h1Ref}>
          <div style={{ ...mono, fontSize:"11px", letterSpacing:"0.14em", textTransform:"uppercase", color:ACCENT, marginBottom:"18px" }}>A daily drip of things that actually change your life</div>
          <h1 style={{ ...serif, fontSize:"clamp(46px,7vw,80px)", fontWeight:900, lineHeight:1.05, letterSpacing:"-0.03em", margin:"0 0 24px", color:DARK }}>
            Small pieces of<br/><em style={{ fontStyle:"italic", color:ACCENT }}>useful</em> knowledge.
          </h1>
        </div>
        <div ref={subRef}>
          <p style={{ ...bodyF, fontSize:"18px", color:"#6b6460", maxWidth:"500px", lineHeight:1.7, margin:"0 0 32px" }}>
            No books to finish. No podcasts to scrub through. One small actionable thing each day — delivered to your feed, filtered to what you actually care about.
          </p>
          <div style={{ display:"flex", gap:"14px", alignItems:"center", flexWrap:"wrap" }}>
            <Btn variant="accent" onClick={()=>setView("signup")} style={{ padding:"13px 34px", fontSize:"13px" }}>Start for free →</Btn>
            <Btn variant="ghost"  onClick={()=>setView("feed")}   style={{ padding:"13px 28px", fontSize:"13px" }}>See a sample feed</Btn>
          </div>
          <div style={{ ...mono, fontSize:"11px", color:"#bbb", letterSpacing:"0.06em", marginTop:"14px" }}>No card required. Cancel anytime.</div>
        </div>
      </div>

      {/* Ticker */}
      <div style={{ borderTop:`1px solid ${BORDER}`, borderBottom:`1px solid ${BORDER}`, overflow:"hidden", padding:"11px 0", background:DARK }}>
        <div style={{ display:"flex", whiteSpace:"nowrap", animation:"marquee 32s linear infinite", ...mono, fontSize:"11px", letterSpacing:"0.12em", color:ACCENT }}>
          {Array(3).fill(["HEALTH","HOME","PRODUCTIVITY","FINANCE","RELATIONSHIPS","FOOD","SLEEP","FOCUS","COOKING"]).flat().map((t,i)=>(
            <span key={i} style={{ marginRight:"24px" }}>{t} ·</span>
          ))}
        </div>
      </div>

      {/* Sample tidbits */}
      <div ref={sampRef} style={{ maxWidth:"740px", margin:"0 auto", padding:"64px 40px" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:"28px" }}>
          <h2 style={{ ...serif, fontSize:"26px", fontWeight:700, letterSpacing:"-0.02em", margin:0 }}>Today's tidbits</h2>
          <span style={{ ...mono, fontSize:"11px", color:"#aaa" }}>{new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}</span>
        </div>
        {SAMPLE_TIDBITS.slice(0,3).map(t=>(
          <div key={t.id} style={{ background:"#fff", border:`1.5px solid ${BORDER}`, borderRadius:"2px", padding:"26px 30px", marginBottom:"12px" }}>
            <div style={{ marginBottom:"10px" }}><Tag topic={t.topic} type={t.type}/></div>
            <h3 style={{ ...serif, fontSize:"17px", fontWeight:700, margin:"0 0 8px", color:DARK }}>{t.title}</h3>
            <p style={{ ...bodyF, fontSize:"14px", color:MUTED, lineHeight:1.65, margin:0 }}>{t.body}</p>
          </div>
        ))}
        <div style={{ textAlign:"center", marginTop:"24px" }}>
          <Btn variant="ghost" onClick={()=>setView("feed")} style={{ padding:"11px 32px" }}>See all tidbits →</Btn>
        </div>
      </div>

      {/* Pricing */}
      <div ref={pricRef} style={{ background:DARK, padding:"72px 40px" }}>
        <div style={{ maxWidth:"960px", margin:"0 auto" }}>
          <div style={{ textAlign:"center", marginBottom:"44px" }}>
            <h2 style={{ ...serif, fontSize:"36px", fontWeight:900, letterSpacing:"-0.02em", color:CREAM, margin:"0 0 12px" }}>Pick your pace</h2>
            <p style={{ ...bodyF, fontSize:"15px", color:"#8a8480", margin:0 }}>Start free. Upgrade when you feel it.</p>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(195px,1fr))", gap:"14px" }}>
            {PLANS.map(plan=><PricingCard key={plan.id} plan={plan} onSelect={()=>setView("signup")}/>)}
          </div>
        </div>
      </div>

      <div style={{ textAlign:"center", padding:"24px 40px", ...mono, fontSize:"11px", color:"#bbb", letterSpacing:"0.06em", borderTop:`1px solid ${BORDER}` }}>
        smaller things — a Tanchee product · {new Date().getFullYear()}
      </div>
    </div>
  );
}

function PricingCard({ plan, onSelect }) {
  return (
    <div style={{ background:plan.highlight?ACCENT:"#2a2724", border:plan.highlight?"none":"1px solid #3a3734", borderRadius:"2px", padding:"30px 22px", position:"relative" }}>
      {plan.highlight && <div style={{ position:"absolute", top:"-1px", right:"18px", background:CREAM, color:ACCENT, ...mono, fontSize:"9px", letterSpacing:"0.14em", padding:"3px 9px", textTransform:"uppercase", fontWeight:600 }}>Popular</div>}
      <div style={{ ...mono, fontSize:"11px", letterSpacing:"0.12em", textTransform:"uppercase", color:plan.highlight?"rgba(255,255,255,0.7)":"#7a7470", marginBottom:"8px" }}>{plan.name}</div>
      <div style={{ marginBottom:"18px" }}>
        <span style={{ ...serif, fontSize:"34px", fontWeight:900, color:plan.highlight?"#fff":CREAM }}>{plan.price}</span>
        <span style={{ ...mono, fontSize:"12px", color:plan.highlight?"rgba(255,255,255,0.6)":"#6a6460" }}>{plan.period}</span>
      </div>
      <ul style={{ listStyle:"none", padding:0, margin:"0 0 20px" }}>
        {plan.features.map(f=>(
          <li key={f} style={{ ...bodyF, fontSize:"12px", color:plan.highlight?"rgba(255,255,255,0.85)":"#9a9490", marginBottom:"7px", paddingLeft:"14px", position:"relative" }}>
            <span style={{ position:"absolute", left:0, color:plan.highlight?"#fff":ACCENT }}>·</span>{f}
          </li>
        ))}
      </ul>
      <button onClick={onSelect} style={{ width:"100%", padding:"9px", background:plan.highlight?"#fff":"transparent", color:plan.highlight?ACCENT:CREAM, border:plan.highlight?"none":"1px solid #4a4744", borderRadius:"2px", ...mono, fontSize:"11px", letterSpacing:"0.06em", cursor:"pointer", fontWeight:600 }}>
        {plan.name==="Free"?"Start free":`Get ${plan.name}`}
      </button>
    </div>
  );
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

function AuthPage({ mode, setView, onAuth }) {
  const [email,    setEmail]    = useState("");
  const [pass,     setPass]     = useState("");
  const [err,      setErr]      = useState("");
  const [loading,  setLoading]  = useState(false);
  const ref = useFadeIn(0, [mode]);

  const validate = () => {
    if (!email.includes("@"))  { setErr("Enter a valid email."); return false; }
    if (pass.length < 6)       { setErr("Password must be at least 6 characters."); return false; }
    return true;
  };

  const submit = async () => {
    if (!validate()) return;
    setLoading(true);
    setErr("");
    try {
      const user = mode === "signup"
        ? await auth.signup(email, pass)
        : await auth.login(email, pass);
      onAuth(user);
      setView(mode === "signup" ? "onboarding" : "feed");
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  const onKey = e => { if (e.key === "Enter") submit(); };

  return (
    <div style={{ maxWidth:"420px", margin:"0 auto", padding:"72px 24px" }}>
      <div ref={ref}>
        <h2 style={{ ...serif, fontSize:"30px", fontWeight:900, letterSpacing:"-0.02em", marginBottom:"6px" }}>
          {mode==="signup"?"Create your account":"Welcome back"}
        </h2>
        <p style={{ ...bodyF, fontSize:"14px", color:MUTED, marginBottom:"32px" }}>
          {mode==="signup"?"Free to start. No card required.":"Sign in to your feed."}
        </p>
        <Input label="Email"    value={email} onChange={setEmail} placeholder="you@example.com" type="email"    error={err&&err.toLowerCase().includes("email")?err:""} />
        <Input label="Password" value={pass}  onChange={setPass}  placeholder="••••••••"         type="password" error={err&&err.toLowerCase().includes("pass")?err:""} />
        {err && !err.toLowerCase().includes("email") && !err.toLowerCase().includes("pass") && (
          <div style={{ ...mono, fontSize:"11px", color:"#c0392b", marginBottom:"12px" }}>{err}</div>
        )}
        <Btn variant="accent" onClick={submit} loading={loading} style={{ width:"100%", padding:"12px", fontSize:"13px", marginBottom:"16px" }} onKeyDown={onKey}>
          {mode==="signup"?"Create account →":"Sign in →"}
        </Btn>
        <div style={{ textAlign:"center", ...mono, fontSize:"11px", color:"#aaa" }}>
          {mode==="signup"
            ? <>Already have an account? <span onClick={()=>setView("login")} style={{ color:ACCENT, cursor:"pointer" }}>Sign in</span></>
            : <>No account? <span onClick={()=>setView("signup")} style={{ color:ACCENT, cursor:"pointer" }}>Sign up free</span></>
          }
        </div>
      </div>
    </div>
  );
}

// ─── Onboarding ───────────────────────────────────────────────────────────────

function Onboarding({ setView, onSavePrefs }) {
  const [selected, setSelected] = useState([]);
  const [loading,  setLoading]  = useState(false);
  const ref = useFadeIn(0, []);

  const toggle = t => setSelected(prev => prev.includes(t) ? prev.filter(x=>x!==t) : [...prev,t]);

  const save = async () => {
    setLoading(true);
    try {
      await users.updateTopics(selected);
      onSavePrefs(selected);
      setView("feed");
    } catch {
      // Non-fatal — store locally and move on
      onSavePrefs(selected);
      setView("feed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth:"580px", margin:"0 auto", padding:"64px 24px" }}>
      <div ref={ref}>
        <div style={{ ...mono, fontSize:"11px", letterSpacing:"0.12em", textTransform:"uppercase", color:ACCENT, marginBottom:"12px" }}>Step 1 of 1</div>
        <h2 style={{ ...serif, fontSize:"32px", fontWeight:900, letterSpacing:"-0.02em", marginBottom:"10px" }}>What do you want to get better at?</h2>
        <p style={{ ...bodyF, fontSize:"15px", color:MUTED, marginBottom:"32px" }}>Pick as many as you like. Your feed will be weighted toward these.</p>
        <div style={{ display:"flex", flexWrap:"wrap", gap:"10px", marginBottom:"36px" }}>
          {ALL_TOPICS.map(t => {
            const on = selected.includes(t);
            return (
              <button key={t} onClick={()=>toggle(t)} style={{ padding:"10px 20px", borderRadius:"2px", ...mono, fontSize:"12px", letterSpacing:"0.06em", cursor:"pointer", background:on?DARK:"#fff", color:on?CREAM:DARK, border:`1.5px solid ${on?DARK:BORDER}`, transition:"all 0.15s" }}>{t}</button>
            );
          })}
        </div>
        <Btn variant="accent" onClick={save} loading={loading} disabled={selected.length===0} style={{ padding:"13px 36px", fontSize:"13px" }}>
          Start my feed →
        </Btn>
        <div style={{ ...mono, fontSize:"11px", color:"#bbb", marginTop:"12px", letterSpacing:"0.06em" }}>
          {selected.length===0?"Select at least one topic":`${selected.length} topic${selected.length>1?"s":""} selected`}
        </div>
      </div>
    </div>
  );
}

// ─── Feed ─────────────────────────────────────────────────────────────────────

function Feed({ user, setView, showToast }) {
  const [tidbits,     setTidbits]     = useState([]);
  const [dismissed,   setDismissed]   = useState(new Set()); // IDs hidden this session
  const [activeTopic, setActiveTopic] = useState("All");
  const [loading,     setLoading]     = useState(true);
  const [err,         setErr]         = useState("");
  const [doneCount,   setDoneCount]   = useState(0);

  const plan = PLANS.find(p=>p.id===(user?.plan||"free"));
  const filterTopics = ["All", ...(user?.topics?.length ? user.topics : ALL_TOPICS)];

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      if (user) {
        const data = await feedApi.get();
        setTidbits(data);
      } else {
        // Guest — use sample data
        setTidbits(SAMPLE_TIDBITS.slice(0, plan.daily));
      }
    } catch {
      setErr("Couldn't reach the server — showing sample tidbits.");
      setTidbits(SAMPLE_TIDBITS.slice(0, plan.daily));
    } finally {
      setLoading(false);
    }
  }, [user, plan.daily]);

  useEffect(() => { loadFeed(); }, [loadFeed]);

  const act = async (id, action, toastMsg) => {
    setDismissed(prev => new Set([...prev, id]));
    if (action === "done") setDoneCount(c => c+1);
    showToast(toastMsg);
    if (user) {
      try { await feedApi.action(id, action); } catch { /* silent */ }
    }
  };

  const visible = tidbits
    .filter(t => !dismissed.has(t.id))
    .filter(t => activeTopic==="All" || t.topic===activeTopic);

  return (
    <div style={{ maxWidth:"680px", margin:"0 auto", padding:"48px 24px" }}>
      {/* Header */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:"28px" }}>
        <div>
          <h2 style={{ ...serif, fontSize:"24px", fontWeight:700, margin:"0 0 4px", letterSpacing:"-0.02em" }}>Your feed</h2>
          <span style={{ ...mono, fontSize:"11px", color:"#aaa" }}>{new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}</span>
        </div>
        <div style={{ textAlign:"right" }}>
          <div style={{ ...mono, fontSize:"11px", color:"#aaa" }}>{doneCount} done today</div>
          <div style={{ ...mono, fontSize:"11px", color:ACCENT, marginTop:"2px", textTransform:"uppercase" }}>{plan.name} plan</div>
        </div>
      </div>

      {err && <ErrBanner msg={err} onDismiss={()=>setErr("")}/>}

      {/* Topic filter */}
      <div style={{ display:"flex", flexWrap:"wrap", gap:"8px", marginBottom:"28px" }}>
        {filterTopics.map(t=>(
          <button key={t} onClick={()=>setActiveTopic(t)} style={{ padding:"6px 14px", borderRadius:"2px", ...mono, fontSize:"11px", letterSpacing:"0.06em", cursor:"pointer", background:activeTopic===t?DARK:"transparent", color:activeTopic===t?CREAM:"#6a6460", border:`1.5px solid ${activeTopic===t?DARK:"#ddd"}`, transition:"all 0.15s" }}>{t}</button>
        ))}
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div>
          {[1,2,3].map(i=>(
            <div key={i} style={{ background:"#fff", border:`1.5px solid ${BORDER}`, borderRadius:"2px", padding:"28px 32px", marginBottom:"16px" }}>
              <Skeleton w="120px" h="12px" mb="14px"/>
              <Skeleton w="70%" h="20px" mb="10px"/>
              <Skeleton h="14px" mb="6px"/>
              <Skeleton w="85%" h="14px" mb="6px"/>
              <Skeleton w="60%" h="14px" mb="0"/>
            </div>
          ))}
        </div>
      )}

      {/* Cards */}
      {!loading && visible.length===0 && (
        <div style={{ textAlign:"center", padding:"80px 0" }}>
          <div style={{ ...serif, fontSize:"22px", color:"#bbb", fontStyle:"italic", marginBottom:"16px" }}>You're all caught up.</div>
          <div style={{ ...mono, fontSize:"11px", color:"#ccc", letterSpacing:"0.06em" }}>Check back tomorrow for new tidbits.</div>
        </div>
      )}

      {!loading && visible.map(t=>(
        <FeedCard key={t.id} tidbit={t}
          onDone={()=>act(t.id,"done","Marked as done ✓")}
          onSave={()=>act(t.id,"saved","Saved ↓")}
          onSkip={()=>act(t.id,"skipped","Skipped")}
        />
      ))}

      {/* Upgrade nudge */}
      {(!user || user.plan==="free") && !loading && (
        <div style={{ marginTop:"36px", background:DARK, borderRadius:"2px", padding:"26px 28px", display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:"14px" }}>
          <div>
            <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.12em", color:ACCENT, marginBottom:"6px" }}>FREE PLAN · 1 TIDBIT/DAY</div>
            <div style={{ ...serif, fontSize:"16px", fontWeight:700, color:CREAM }}>Want 5× more every day?</div>
          </div>
          <Btn variant="accent" onClick={()=>setView("upgrade")}>Upgrade to Spark →</Btn>
        </div>
      )}
    </div>
  );
}

function EntityChips({ text }) {
  const { people, places, numbers } = parseText(text);
  const nouns = FEATURES.NLP_NOUNS ? extractNouns(text) : [];

  const chips = [
    ...numbers.map(v => ({ label: v, kind: "number" })),
    ...people.map(v  => ({ label: v, kind: "person" })),
    ...places.map(v  => ({ label: v, kind: "place"  })),
    ...nouns.map(v   => ({ label: v, kind: "noun"   })),
  ];
  if (!chips.length) return null;

  const kindStyle = {
    number: { background: "#eef6ff", color: "#1a4f7a" },
    person: { background: "#fef3e2", color: "#8a5000" },
    place:  { background: "#e8f4e8", color: "#2a6b2a" },
    noun:   { background: "#f5f5f5", color: "#555"    },
  };

  return (
    <div style={{ display:"flex", flexWrap:"wrap", gap:"6px", margin:"12px 0 18px" }}>
      {chips.map((c, i) => (
        <span key={i} style={{ ...mono, fontSize:"10px", letterSpacing:"0.06em", padding:"3px 8px", borderRadius:"2px", ...kindStyle[c.kind] }}>
          {c.label}
        </span>
      ))}
    </div>
  );
}

function FeedCard({ tidbit, onDone, onSave, onSkip }) {
  const [leaving, setLeaving] = useState(false);
  const act = fn => { setLeaving(true); setTimeout(fn, 320); };
  return (
    <div style={{ background:"#fff", border:`1.5px solid ${BORDER}`, borderRadius:"2px", padding:"28px 32px 24px", marginBottom:"16px", opacity:leaving?0:1, transform:leaving?"translateX(20px)":"translateX(0)", transition:"opacity 0.32s ease, transform 0.32s ease" }}>
      <div style={{ marginBottom:"12px" }}><Tag topic={tidbit.topic} type={tidbit.type}/></div>
      <h3 style={{ ...serif, fontSize:"19px", fontWeight:700, color:DARK, margin:"0 0 10px", lineHeight:1.3, letterSpacing:"-0.01em" }}>{tidbit.title}</h3>
      <p style={{ ...bodyF, fontSize:"15px", color:"#5a5450", lineHeight:1.7, margin:"0 0 0" }}>{tidbit.body}</p>
      <EntityChips text={tidbit.body} />
      <div style={{ display:"flex", gap:"10px", alignItems:"center" }}>
        <Btn variant="primary" small onClick={()=>act(onDone)}>✓ Done it</Btn>
        <Btn variant="ghost"   small onClick={()=>act(onSave)}>↓ Save</Btn>
        <button onClick={()=>act(onSkip)} style={{ marginLeft:"auto", ...mono, fontSize:"11px", color:"#ccc", background:"none", border:"none", cursor:"pointer", letterSpacing:"0.06em" }}>Skip →</button>
      </div>
    </div>
  );
}

// ─── Upgrade ──────────────────────────────────────────────────────────────────

function UpgradePage({ user, onUpgrade, setView }) {
  const [selectedPlan, setSelectedPlan] = useState("spark");
  const [step,         setStep]         = useState("plans"); // plans | checkout | success
  const [card,         setCard]         = useState({ name:"", number:"", expiry:"", cvc:"" });
  const [processing,   setProcessing]   = useState(false);
  const [err,          setErr]          = useState("");
  const ref = useFadeIn(0, [step]);
  const chosen = PLANS.find(p=>p.id===selectedPlan);

  // If Stripe is configured, redirect to hosted Checkout
  const pay = async () => {
    if (!card.name || card.number.replace(/\s/g,"").length<15 || card.expiry.length<4 || card.cvc.length<3) {
      setErr("Please fill in all card fields."); return;
    }
    setErr("");
    setProcessing(true);
    try {
      // Try real Stripe checkout first
      await payments.checkout(selectedPlan);
      // If no redirect (Stripe not configured), simulate locally
    } catch {
      // Stripe not configured — simulate for demo
      await new Promise(r=>setTimeout(r,1600));
      onUpgrade(selectedPlan);
      setStep("success");
    } finally {
      setProcessing(false);
    }
  };

  if (step==="success") return (
    <div style={{ maxWidth:"480px", margin:"0 auto", padding:"80px 24px", textAlign:"center" }}>
      <div ref={ref}>
        <div style={{ fontSize:"48px", marginBottom:"20px" }}>✓</div>
        <h2 style={{ ...serif, fontSize:"28px", fontWeight:900, letterSpacing:"-0.02em", marginBottom:"10px" }}>You're on {chosen.name}.</h2>
        <p style={{ ...bodyF, fontSize:"15px", color:MUTED, marginBottom:"28px" }}>Your feed is now unlocked. Enjoy {chosen.daily===999?"unlimited":chosen.daily} tidbits a day.</p>
        <Btn variant="accent" onClick={()=>setView("feed")} style={{ padding:"12px 32px", fontSize:"13px" }}>Go to my feed →</Btn>
      </div>
    </div>
  );

  if (step==="checkout") return (
    <div style={{ maxWidth:"480px", margin:"0 auto", padding:"64px 24px" }}>
      <div ref={ref}>
        <button onClick={()=>setStep("plans")} style={{ ...mono, fontSize:"11px", color:MUTED, background:"none", border:"none", cursor:"pointer", marginBottom:"24px", letterSpacing:"0.06em" }}>← Back</button>
        <h2 style={{ ...serif, fontSize:"26px", fontWeight:900, letterSpacing:"-0.02em", marginBottom:"6px" }}>Checkout</h2>
        <div style={{ ...mono, fontSize:"12px", color:ACCENT, letterSpacing:"0.08em", marginBottom:"28px" }}>{chosen.name} — {chosen.price}{chosen.period}</div>
        {err && <ErrBanner msg={err} onDismiss={()=>setErr("")}/>}
        <Input label="Cardholder name" value={card.name}   onChange={v=>setCard(c=>({...c,name:v}))}   placeholder="Jane Smith"/>
        <Input label="Card number"     value={card.number} onChange={v=>setCard(c=>({...c,number:v.replace(/\D/g,"").slice(0,16)}))} placeholder="1234 5678 9012 3456"/>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"12px" }}>
          <Input label="Expiry" value={card.expiry} onChange={v=>setCard(c=>({...c,expiry:v}))} placeholder="MM/YY"/>
          <Input label="CVC"    value={card.cvc}    onChange={v=>setCard(c=>({...c,cvc:v.slice(0,4)}))} placeholder="123"/>
        </div>
        <div style={{ background:"#f5f2ef", borderRadius:"2px", padding:"12px 16px", ...mono, fontSize:"11px", color:MUTED, letterSpacing:"0.06em", marginBottom:"20px" }}>
          🔒 Payments processed by Stripe. No card data hits our servers.
        </div>
        <Btn variant="accent" onClick={pay} loading={processing} style={{ width:"100%", padding:"13px", fontSize:"13px" }}>
          Pay {chosen.price}/mo →
        </Btn>
      </div>
    </div>
  );

  return (
    <div style={{ maxWidth:"760px", margin:"0 auto", padding:"64px 24px" }}>
      <div ref={ref}>
        <h2 style={{ ...serif, fontSize:"32px", fontWeight:900, letterSpacing:"-0.02em", marginBottom:"6px" }}>Upgrade your feed</h2>
        <p style={{ ...bodyF, fontSize:"15px", color:MUTED, marginBottom:"36px" }}>More tidbits. Smarter personalization.</p>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(160px,1fr))", gap:"12px", marginBottom:"32px" }}>
          {PLANS.filter(p=>p.id!=="free").map(plan=>(
            <div key={plan.id} onClick={()=>setSelectedPlan(plan.id)} style={{ cursor:"pointer", border:`2px solid ${selectedPlan===plan.id?ACCENT:BORDER}`, borderRadius:"2px", padding:"20px 16px", background:selectedPlan===plan.id?"#fff8f2":"#fff", transition:"all 0.15s" }}>
              <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.12em", textTransform:"uppercase", color:ACCENT, marginBottom:"6px" }}>{plan.name}</div>
              <div style={{ ...serif, fontSize:"26px", fontWeight:900, marginBottom:"6px" }}>{plan.price}<span style={{ ...mono, fontSize:"12px", color:MUTED }}>{plan.period}</span></div>
              <ul style={{ listStyle:"none", padding:0, margin:0 }}>
                {plan.features.map(f=><li key={f} style={{ ...bodyF, fontSize:"12px", color:MUTED, marginBottom:"5px", paddingLeft:"12px", position:"relative" }}><span style={{ position:"absolute", left:0, color:ACCENT }}>·</span>{f}</li>)}
              </ul>
            </div>
          ))}
        </div>
        <Btn variant="accent" onClick={()=>{ if(!user){setView("signup");}else{setStep("checkout");} }} style={{ padding:"13px 36px", fontSize:"13px" }}>
          Continue with {chosen.name} →
        </Btn>
        {!user && <div style={{ ...mono, fontSize:"11px", color:"#aaa", marginTop:"10px", letterSpacing:"0.06em" }}>You'll be asked to sign up first.</div>}
      </div>
    </div>
  );
}

// ─── Admin ────────────────────────────────────────────────────────────────────

function Admin({ showToast }) {
  const [adminTab,    setAdminTab]    = useState("tidbits");
  const [tidbits,     setTidbits]     = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [err,         setErr]         = useState("");
  const [editingId,   setEditingId]   = useState(null);
  const [filterStatus,setFilterStatus]= useState("all");
  const [aiLoading,   setAiLoading]   = useState(false);

  const blank = { title:"", body:"", topic:ALL_TOPICS[0], type:"How-To", status:"draft" };
  const [form, setForm] = useState(blank);

  // Load tidbits from API
  const loadTidbits = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const data = await tidbitApi.list();
      setTidbits(data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTidbits(); }, [loadTidbits]);

  const published = tidbits.filter(t=>t.status==="published").length;
  const drafts    = tidbits.filter(t=>t.status==="draft").length;

  const saveNew = async () => {
    if (!form.title||!form.body) { showToast("Title and body required"); return; }
    try {
      if (editingId) {
        const updated = await tidbitApi.update(editingId, form);
        setTidbits(prev=>prev.map(t=>t.id===editingId?updated:t));
        showToast("Tidbit updated ✓");
        setEditingId(null);
      } else {
        const created = await tidbitApi.create(form);
        setTidbits(prev=>[...prev, created]);
        showToast("Tidbit added ✓");
      }
      setForm(blank);
      setAdminTab("tidbits");
    } catch (e) {
      showToast(`Error: ${e.message}`);
    }
  };

  const startEdit = t => { setForm({ title:t.title, body:t.body, topic:t.topic, type:t.type, status:t.status }); setEditingId(t.id); setAdminTab("new"); };

  const deleteTidbit = async id => {
    try {
      await tidbitApi.delete(id);
      setTidbits(prev=>prev.filter(t=>t.id!==id));
      showToast("Deleted");
    } catch (e) { showToast(`Error: ${e.message}`); }
  };

  const toggleStatus = async t => {
    const next = t.status==="published"?"draft":"published";
    try {
      const updated = await tidbitApi.update(t.id, { ...t, status:next });
      setTidbits(prev=>prev.map(x=>x.id===t.id?updated:x));
      showToast(next==="published"?"Published ✓":"Unpublished");
    } catch (e) { showToast(`Error: ${e.message}`); }
  };

  const generateWithAI = async () => {
    setAiLoading(true);
    try {
      const result = await aiApi.generate(form.topic, form.type);
      setForm(f=>({...f, title:result.title, body:result.body}));
      showToast("AI drafted a tidbit ✓");
    } catch (e) {
      // Fallback: call Anthropic API directly from browser (same as before)
      try {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({
            model:"claude-sonnet-4-20250514", max_tokens:600,
            messages:[{role:"user",content:`Generate a single actionable tidbit for topic "${form.topic}", type "${form.type}". Respond ONLY with JSON: {"title":"...","body":"..."}`}]
          })
        });
        const data = await res.json();
        const raw = data.content?.find(b=>b.type==="text")?.text||"";
        const parsed = JSON.parse(raw.replace(/```json|```/g,"").trim());
        setForm(f=>({...f, title:parsed.title, body:parsed.body}));
        showToast("AI drafted a tidbit ✓");
      } catch {
        showToast("AI generation failed — try again");
      }
    } finally { setAiLoading(false); }
  };

  const visible = tidbits.filter(t=>filterStatus==="all"||t.status===filterStatus);
  const tabStyle = active => ({ ...mono, fontSize:"11px", letterSpacing:"0.1em", textTransform:"uppercase", padding:"8px 18px", cursor:"pointer", background:active?DARK:"transparent", color:active?CREAM:MUTED, border:`1px solid ${active?DARK:BORDER}`, borderRadius:"2px", transition:"all 0.15s" });

  return (
    <div style={{ maxWidth:"960px", margin:"0 auto", padding:"40px 24px" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:"32px", flexWrap:"wrap", gap:"16px" }}>
        <div>
          <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.14em", textTransform:"uppercase", color:ACCENT, marginBottom:"6px" }}>Admin Panel</div>
          <h2 style={{ ...serif, fontSize:"28px", fontWeight:900, letterSpacing:"-0.02em", margin:0 }}>Content Studio</h2>
        </div>
        <div style={{ display:"flex", gap:"8px" }}>
          {["tidbits","new","stats","ingest"].map(t=>(
            <button key={t} onClick={()=>{ setAdminTab(t); if(t!=="new"){setEditingId(null);setForm(blank);} }} style={tabStyle(adminTab===t)}>
              {t==="new"?(editingId?"Edit":"+ New"):t==="ingest"?"⚙ Ingest":t}
            </button>
          ))}
        </div>
      </div>

      {err && <ErrBanner msg={err} onDismiss={()=>setErr("")}/>}

      {adminTab==="stats"   && <AdminStats tidbits={tidbits} published={published} drafts={drafts}/>}
      {adminTab==="ingest"  && <AdminIngest showToast={showToast}/>}

      {adminTab==="tidbits" && (
        <div>
          <div style={{ display:"flex", gap:"8px", marginBottom:"20px" }}>
            {["all","published","draft"].map(s=>(
              <button key={s} onClick={()=>setFilterStatus(s)} style={{ ...tabStyle(filterStatus===s), textTransform:"capitalize", fontSize:"10px" }}>
                {s} ({s==="all"?tidbits.length:s==="published"?published:drafts})
              </button>
            ))}
          </div>
          {loading ? (
            <div style={{ border:`1px solid ${BORDER}`, borderRadius:"2px", overflow:"hidden" }}>
              {[1,2,3,4].map(i=>(
                <div key={i} style={{ padding:"16px 20px", borderBottom:`1px solid ${BORDER}`, background:"#fff" }}>
                  <Skeleton w="140px" h="12px" mb="8px"/> <Skeleton w="55%" h="16px" mb="6px"/> <Skeleton w="80%" h="12px" mb="0"/>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ border:`1px solid ${BORDER}`, borderRadius:"2px", overflow:"hidden" }}>
              {visible.map((t,i)=>(
                <div key={t.id} style={{ display:"flex", alignItems:"flex-start", gap:"16px", padding:"16px 20px", borderBottom:i<visible.length-1?`1px solid ${BORDER}`:"none", background:"#fff" }}>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ display:"flex", gap:"8px", marginBottom:"4px", alignItems:"center", flexWrap:"wrap" }}>
                      <Tag topic={t.topic} type={t.type}/>
                      <span style={{ ...mono, fontSize:"9px", letterSpacing:"0.1em", textTransform:"uppercase", padding:"2px 7px", borderRadius:"2px", background:t.status==="published"?"#e8f4e8":"#f5f5f5", color:t.status==="published"?"#2a6b2a":"#888" }}>{t.status}</span>
                    </div>
                    <div style={{ ...serif, fontSize:"15px", fontWeight:700, color:DARK, marginBottom:"2px" }}>{t.title}</div>
                    <div style={{ ...bodyF, fontSize:"12px", color:MUTED, lineHeight:1.5, overflow:"hidden", textOverflow:"ellipsis", display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical" }}>{t.body}</div>
                  </div>
                  <div style={{ display:"flex", gap:"6px", flexShrink:0, marginTop:"4px" }}>
                    <Btn variant="ghost"  small onClick={()=>toggleStatus(t)}>{t.status==="published"?"Unpublish":"Publish"}</Btn>
                    <Btn variant="ghost"  small onClick={()=>startEdit(t)}>Edit</Btn>
                    <Btn variant="danger" small onClick={()=>deleteTidbit(t.id)}>✕</Btn>
                  </div>
                </div>
              ))}
              {visible.length===0 && <div style={{ padding:"40px", textAlign:"center", ...mono, fontSize:"12px", color:"#ccc" }}>No tidbits here.</div>}
            </div>
          )}
        </div>
      )}

      {adminTab==="new" && (
        <div style={{ maxWidth:"600px" }}>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:"12px", marginBottom:"4px" }}>
            <Select label="Topic"  value={form.topic}  onChange={v=>setForm(f=>({...f,topic:v}))}  options={ALL_TOPICS}/>
            <Select label="Type"   value={form.type}   onChange={v=>setForm(f=>({...f,type:v}))}   options={Object.keys(TYPE_META)}/>
            <Select label="Status" value={form.status} onChange={v=>setForm(f=>({...f,status:v}))} options={["draft","published"]}/>
          </div>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:"6px" }}>
            <label style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED }}>Title</label>
            <button onClick={generateWithAI} disabled={aiLoading} style={{ ...mono, fontSize:"10px", letterSpacing:"0.08em", textTransform:"uppercase", background:aiLoading?"#f0f0f0":"#fff8f2", color:aiLoading?"#aaa":ACCENT, border:`1px solid ${aiLoading?BORDER:ACCENT}`, padding:"4px 12px", borderRadius:"2px", cursor:aiLoading?"not-allowed":"pointer" }}>
              {aiLoading?"Generating...":"✦ AI Generate"}
            </button>
          </div>
          <Input value={form.title} onChange={v=>setForm(f=>({...f,title:v}))} placeholder="Short punchy title..."/>
          <Input label="Body" value={form.body} onChange={v=>setForm(f=>({...f,body:v}))} placeholder="The actionable insight — keep it under 60 words..." multiline/>
          {form.title&&form.body&&(
            <div style={{ marginBottom:"20px" }}>
              <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"10px" }}>Preview</div>
              <div style={{ background:"#fff", border:`1.5px solid ${BORDER}`, borderRadius:"2px", padding:"22px 26px" }}>
                <div style={{ marginBottom:"10px" }}><Tag topic={form.topic} type={form.type}/></div>
                <h3 style={{ ...serif, fontSize:"18px", fontWeight:700, color:DARK, margin:"0 0 8px" }}>{form.title}</h3>
                <p style={{ ...bodyF, fontSize:"14px", color:MUTED, lineHeight:1.65, margin:0 }}>{form.body}</p>
              </div>
            </div>
          )}
          <div style={{ display:"flex", gap:"10px" }}>
            <Btn variant="accent" onClick={saveNew}>{editingId?"Save changes":"Add tidbit"}</Btn>
            <Btn variant="ghost"  onClick={()=>{ setForm(blank); setEditingId(null); setAdminTab("tidbits"); }}>Cancel</Btn>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminStats({ tidbits, published, drafts }) {
  const topicCounts = ALL_TOPICS.map(t=>({topic:t,count:tidbits.filter(x=>x.topic===t).length})).sort((a,b)=>b.count-a.count);
  const typeCounts  = Object.keys(TYPE_META).map(t=>({type:t,count:tidbits.filter(x=>x.type===t).length}));
  const maxCount    = Math.max(...topicCounts.map(t=>t.count),1);
  return (
    <div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(150px,1fr))", gap:"14px", marginBottom:"36px" }}>
        {[
          { label:"Total tidbits", value:tidbits.length },
          { label:"Published",     value:published, color:"#2a6b2a" },
          { label:"Drafts",        value:drafts },
          { label:"Topics covered",value:[...new Set(tidbits.map(t=>t.topic))].length },
        ].map(s=>(
          <div key={s.label} style={{ background:"#fff", border:`1.5px solid ${BORDER}`, borderRadius:"2px", padding:"20px 22px" }}>
            <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"8px" }}>{s.label}</div>
            <div style={{ ...serif, fontSize:"36px", fontWeight:900, color:s.color||DARK }}>{s.value}</div>
          </div>
        ))}
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"20px" }}>
        <div style={{ background:"#fff", border:`1.5px solid ${BORDER}`, borderRadius:"2px", padding:"22px 24px" }}>
          <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"18px" }}>By topic</div>
          {topicCounts.map(({topic,count})=>(
            <div key={topic} style={{ marginBottom:"10px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:"4px" }}>
                <span style={{ ...mono, fontSize:"11px", color:DARK }}>{topic}</span>
                <span style={{ ...mono, fontSize:"11px", color:MUTED }}>{count}</span>
              </div>
              <div style={{ height:"4px", background:BORDER, borderRadius:"2px", overflow:"hidden" }}>
                <div style={{ height:"100%", width:`${(count/maxCount)*100}%`, background:ACCENT, borderRadius:"2px", transition:"width 0.5s ease" }}/>
              </div>
            </div>
          ))}
        </div>
        <div style={{ background:"#fff", border:`1.5px solid ${BORDER}`, borderRadius:"2px", padding:"22px 24px" }}>
          <div style={{ ...mono, fontSize:"10px", letterSpacing:"0.1em", textTransform:"uppercase", color:MUTED, marginBottom:"18px" }}>By type</div>
          {typeCounts.map(({type,count})=>{
            const m=TYPE_META[type];
            return (
              <div key={type} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:"12px" }}>
                <span style={{ ...mono, fontSize:"10px", letterSpacing:"0.08em", textTransform:"uppercase", padding:"3px 10px", borderRadius:"2px", background:m.bg, color:m.text, fontWeight:600 }}>{type}</span>
                <span style={{ ...serif, fontSize:"22px", fontWeight:700, color:DARK }}>{count}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── App Root ─────────────────────────────────────────────────────────────────

export default function App() {
  const [view,  setView]  = useState("landing");
  const [user,  setUser]  = useState(null);
  const [toast, setToast] = useState(null);
  const [booting, setBooting] = useState(true);

  const showToast = useCallback(msg => {
    setToast(msg);
    setTimeout(()=>setToast(null), 2200);
  }, []);

  // Rehydrate session from stored JWT on mount
  useEffect(()=>{
    const rehydrate = async () => {
      const { token } = await import("./lib/api.js");
      if (token.get()) {
        try {
          const me = await auth.me();
          setUser(me);
        } catch {
          token.clear(); // expired / invalid
        }
      }
      setBooting(false);
    };
    rehydrate();
  }, []);

  const handleAuth   = u  => setUser(u);
  const handleLogout = () => { auth.logout(); setUser(null); setView("landing"); showToast("Signed out"); };
  const handlePrefs  = topics => setUser(u=>({...u, topics}));
  const handleUpgrade= plan  => setUser(u=>({...u, plan}));

  // Guard admin route
  useEffect(()=>{ if (view==="admin"&&(!user||!user.is_admin)) setView("login"); }, [view, user]);

  if (booting) return (
    <div style={{ display:"flex", alignItems:"center", justifyContent:"center", height:"100vh", background:CREAM }}>
      <div style={{ ...mono, fontSize:"12px", color:"#ccc", letterSpacing:"0.1em" }}>loading...</div>
    </div>
  );

  return (
    <div style={{ ...bodyF, background:CREAM, minHeight:"100vh", color:DARK }}>
      <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,700;0,900;1,700&family=Lora:wght@400;500&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet"/>
      <style>{`
        @keyframes fadeSlide { from{opacity:0;transform:translate(-50%,-8px);}to{opacity:1;transform:translate(-50%,0);} }
        @keyframes marquee   { from{transform:translateX(0);}to{transform:translateX(-50%);} }
        @keyframes pulse     { 0%,100%{opacity:1;}50%{opacity:0.45;} }
        *{box-sizing:border-box;margin:0;padding:0;}
        body{background:${CREAM};}
        button{transition:filter 0.15s;}
        button:hover:not(:disabled){filter:brightness(0.88);}
        textarea{font-family:'Lora',serif!important;}
      `}</style>

      <Toast msg={toast}/>
      <Nav view={view} setView={setView} user={user} onLogout={handleLogout}/>

      {view==="landing"    && <Landing setView={setView}/>}
      {view==="signup"     && <AuthPage mode="signup" setView={setView} onAuth={handleAuth}/>}
      {view==="login"      && <AuthPage mode="login"  setView={setView} onAuth={handleAuth}/>}
      {view==="onboarding" && <Onboarding setView={setView} onSavePrefs={handlePrefs}/>}
      {view==="feed"       && <Feed user={user} setView={setView} showToast={showToast}/>}
      {view==="upgrade"    && <UpgradePage user={user} onUpgrade={handleUpgrade} setView={setView}/>}
      {view==="admin"      && <Admin showToast={showToast}/>}
    </div>
  );
}
