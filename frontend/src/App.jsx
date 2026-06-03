import { useState, useEffect, useRef, useCallback } from "react";

// ─── Constants ────────────────────────────────────────────────────────────────

const ACCENT = "#c97b2a";
const DARK = "#1a1714";
const CREAM = "#faf8f5";
const BORDER = "#e8e2d9";
const MUTED = "#7a7470";

const ALL_TOPICS = ["Health", "Home", "Productivity", "Finance", "Relationships", "Food", "Sleep", "Focus", "Cooking"];

const TYPE_META = {
  "How-To":       { bg: "#e8f4e8", text: "#2a6b2a" },
  "Habit":        { bg: "#fef3e2", text: "#8a5000" },
  "Mindset Shift":{ bg: "#f0eaf8", text: "#5a3a8a" },
  "Fact":         { bg: "#e2eef8", text: "#1a4f7a" },
};

const PLANS = [
  { id: "free",  name: "Free",  price: "$0",    period: "",    daily: 1,   features: ["1 tidbit / day", "No topic filtering", "Web access"], highlight: false },
  { id: "spark", name: "Spark", price: "$4.99", period: "/mo", daily: 5,   features: ["5 tidbits / day", "Choose 3 interest topics", "Save favorites"], highlight: false },
  { id: "flow",  name: "Flow",  price: "$9.99", period: "/mo", daily: 999, features: ["Unlimited tidbits", "Full topic control", ""Done it" tracking", "Feed personalization"], highlight: true },
  { id: "deep",  name: "Deep",  price: "$19.99",period: "/mo", daily: 999, features: ["Everything in Flow", "Weekly themed digests", "Early access", "Priority support"], highlight: false },
];

const SEED_TIDBITS = [
  { id: 1, topic: "Home",         type: "How-To",        title: "Hang shirts without stretching the collar",       body: "Fold the shirt in half vertically, then drape it over the hanger bar. The collar never touches the hanger. Works for every knit fabric.", status: "published", createdAt: "2026-05-28" },
  { id: 2, topic: "Health",       type: "Habit",         title: "Drink water before you decide you're hungry",     body: "The hypothalamus regulates both hunger and thirst. When you feel a sudden urge to snack, drink a full glass first and wait 10 minutes. Most of the time, it passes.", status: "published", createdAt: "2026-05-29" },
  { id: 3, topic: "Productivity", type: "Mindset Shift", title: "Two-minute rule for tiny tasks",                  body: "If completing something takes less than 2 minutes, do it immediately rather than scheduling it. The mental overhead of tracking the task costs more than just doing it.", status: "published", createdAt: "2026-05-29" },
  { id: 4, topic: "Finance",      type: "Fact",          title: "Set your savings to transfer the day after payday", body: "Willpower is finite. Automating savings to move 24 hours after your paycheck lands means you never consciously 'give up' the money — it was never in your spending account.", status: "published", createdAt: "2026-05-30" },
  { id: 5, topic: "Relationships",type: "How-To",        title: "End arguments faster with one question",          body: "Ask: 'What would make you feel heard right now?' It shifts from debate mode to listening mode instantly. Most conflicts aren't about the surface issue.", status: "published", createdAt: "2026-05-30" },
  { id: 6, topic: "Food",         type: "How-To",        title: "Revive stale bread in 5 minutes",                 body: "Run the loaf under cold water briefly, then bake at 350°F for 5–8 minutes. The steam from the water rehydrates the crumb. Works on baguettes, sourdough, rolls.", status: "published", createdAt: "2026-05-31" },
  { id: 7, topic: "Sleep",        type: "Habit",         title: "Drop your room 2°F before bed",                   body: "Core body temperature needs to fall to initiate sleep. Setting your thermostat to 66–68°F about 30 minutes before sleep onset shortens the time it takes to fall asleep by up to 15 minutes.", status: "draft", createdAt: "2026-06-01" },
  { id: 8, topic: "Focus",        type: "Fact",          title: "The browser tab that costs you 23 minutes",       body: "After a single notification interrupts focused work, it takes an average of 23 minutes to fully return to the original task. Closing all non-essential tabs before a work block isn't optional — it's the task.", status: "draft", createdAt: "2026-06-01" },
];

// ─── Utilities ────────────────────────────────────────────────────────────────

const mono = { fontFamily: "'DM Mono', monospace" };
const serif = { fontFamily: "'Playfair Display', serif" };
const body = { fontFamily: "'Lora', serif" };

function useMount() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { const t = setTimeout(() => setMounted(true), 60); return () => clearTimeout(t); }, []);
  return mounted;
}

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
  // eslint-disable-next-line
  }, deps);
  return ref;
}

// ─── Shared UI Atoms ──────────────────────────────────────────────────────────

function Btn({ children, variant = "primary", onClick, style = {}, disabled = false, small = false }) {
  const base = {
    border: "none", borderRadius: "2px", cursor: disabled ? "not-allowed" : "pointer",
    fontFamily: "'DM Mono', monospace", letterSpacing: "0.06em",
    fontSize: small ? "11px" : "12px", fontWeight: 500,
    padding: small ? "6px 14px" : "10px 22px",
    opacity: disabled ? 0.5 : 1, transition: "filter 0.15s",
    ...style,
  };
  const variants = {
    primary:   { background: DARK,        color: CREAM },
    accent:    { background: ACCENT,      color: "#fff" },
    ghost:     { background: "transparent", color: MUTED,  border: `1.5px solid ${BORDER}` },
    danger:    { background: "transparent", color: "#c0392b", border: "1.5px solid #f5c6c6" },
    dark:      { background: DARK,        color: CREAM },
  };
  return <button onClick={onClick} disabled={disabled} style={{ ...base, ...variants[variant], ...style }}
    onMouseEnter={e => { if (!disabled) e.currentTarget.style.filter = "brightness(0.88)"; }}
    onMouseLeave={e => { e.currentTarget.style.filter = ""; }}
  >{children}</button>;
}

function Tag({ topic, type }) {
  const m = TYPE_META[type] || { bg: "#f0f0f0", text: "#555" };
  return (
    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
      <span style={{ ...mono, fontSize: "10px", letterSpacing: "0.12em", textTransform: "uppercase", color: "#aaa" }}>{topic}</span>
      <span style={{ color: "#ccc", fontSize: "10px" }}>·</span>
      <span style={{ ...mono, fontSize: "10px", letterSpacing: "0.08em", textTransform: "uppercase", padding: "2px 8px", borderRadius: "2px", background: m.bg, color: m.text, fontWeight: 600 }}>{type}</span>
    </div>
  );
}

function Toast({ msg }) {
  if (!msg) return null;
  return (
    <div style={{ position: "fixed", top: "24px", left: "50%", transform: "translateX(-50%)", background: DARK, color: CREAM, padding: "10px 24px", borderRadius: "2px", fontSize: "13px", ...mono, letterSpacing: "0.06em", zIndex: 9999, animation: "fadeSlide 0.25s ease", whiteSpace: "nowrap" }}>
      {msg}
    </div>
  );
}

function Modal({ children, onClose }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(26,23,20,0.7)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: CREAM, borderRadius: "2px", width: "100%", maxWidth: "520px", maxHeight: "90vh", overflowY: "auto", position: "relative" }}>
        <button onClick={onClose} style={{ position: "absolute", top: "16px", right: "20px", background: "none", border: "none", fontSize: "20px", color: MUTED, cursor: "pointer", lineHeight: 1 }}>×</button>
        {children}
      </div>
    </div>
  );
}

function Input({ label, value, onChange, placeholder, type = "text", multiline = false }) {
  const sharedStyle = { width: "100%", padding: "10px 14px", border: `1.5px solid ${BORDER}`, borderRadius: "2px", fontSize: "14px", ...body, color: DARK, background: "#fff", outline: "none", resize: multiline ? "vertical" : "none", boxSizing: "border-box" };
  return (
    <div style={{ marginBottom: "16px" }}>
      {label && <label style={{ display: "block", ...mono, fontSize: "10px", letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED, marginBottom: "6px" }}>{label}</label>}
      {multiline
        ? <textarea rows={4} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} style={sharedStyle} />
        : <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} style={sharedStyle} />
      }
    </div>
  );
}

function Select({ label, value, onChange, options }) {
  return (
    <div style={{ marginBottom: "16px" }}>
      {label && <label style={{ display: "block", ...mono, fontSize: "10px", letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED, marginBottom: "6px" }}>{label}</label>}
      <select value={value} onChange={e => onChange(e.target.value)} style={{ width: "100%", padding: "10px 14px", border: `1.5px solid ${BORDER}`, borderRadius: "2px", fontSize: "14px", ...body, color: DARK, background: "#fff", outline: "none", appearance: "none", boxSizing: "border-box" }}>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

// ─── Nav ──────────────────────────────────────────────────────────────────────

function Nav({ view, setView, user, onLogout }) {
  return (
    <nav style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 40px", borderBottom: `1px solid ${BORDER}`, background: CREAM, position: "sticky", top: 0, zIndex: 200 }}>
      <div onClick={() => setView("landing")} style={{ ...serif, fontSize: "20px", fontWeight: 900, letterSpacing: "-0.02em", cursor: "pointer" }}>
        smaller things<span style={{ color: ACCENT }}>.</span>
      </div>
      <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
        {user ? (
          <>
            <span style={{ ...mono, fontSize: "11px", color: "#aaa", letterSpacing: "0.06em" }}>{user.email}</span>
            {user.isAdmin && (
              <Btn variant="ghost" small onClick={() => setView("admin")}>Admin</Btn>
            )}
            <Btn variant="ghost" small onClick={() => setView("feed")}>Feed</Btn>
            <Btn variant="ghost" small onClick={onLogout}>Sign out</Btn>
          </>
        ) : (
          <>
            <Btn variant="ghost" small onClick={() => setView("login")}>Sign in</Btn>
            <Btn variant="accent" small onClick={() => setView("feed")}>Try it free →</Btn>
          </>
        )}
      </div>
    </nav>
  );
}

// ─── Landing ──────────────────────────────────────────────────────────────────

function Landing({ setView }) {
  const h1Ref = useFadeIn(0, []);
  const subRef = useFadeIn(140, []);
  const sampRef = useFadeIn(260, []);
  const pricRef = useFadeIn(380, []);

  return (
    <div>
      {/* Hero */}
      <div style={{ maxWidth: "900px", margin: "0 auto", padding: "80px 40px 56px" }}>
        <div ref={h1Ref}>
          <div style={{ ...mono, fontSize: "11px", letterSpacing: "0.14em", textTransform: "uppercase", color: ACCENT, marginBottom: "18px" }}>A daily drip of things that actually change your life</div>
          <h1 style={{ ...serif, fontSize: "clamp(46px, 7vw, 80px)", fontWeight: 900, lineHeight: 1.05, letterSpacing: "-0.03em", margin: "0 0 24px", color: DARK }}>
            Small pieces of<br /><em style={{ fontStyle: "italic", color: ACCENT }}>useful</em> knowledge.
          </h1>
        </div>
        <div ref={subRef}>
          <p style={{ ...body, fontSize: "18px", color: "#6b6460", maxWidth: "500px", lineHeight: 1.7, margin: "0 0 32px" }}>
            No books to finish. No podcasts to scrub through. One small actionable thing each day — delivered to your feed, filtered to what you actually care about.
          </p>
          <div style={{ display: "flex", gap: "14px", alignItems: "center", flexWrap: "wrap" }}>
            <Btn variant="accent" onClick={() => setView("signup")} style={{ padding: "13px 34px", fontSize: "13px" }}>Start for free →</Btn>
            <Btn variant="ghost" onClick={() => setView("feed")} style={{ padding: "13px 28px", fontSize: "13px" }}>See a sample feed</Btn>
          </div>
          <div style={{ ...mono, fontSize: "11px", color: "#bbb", letterSpacing: "0.06em", marginTop: "14px" }}>No card required. Cancel anytime.</div>
        </div>
      </div>

      {/* Ticker */}
      <div style={{ borderTop: `1px solid ${BORDER}`, borderBottom: `1px solid ${BORDER}`, overflow: "hidden", padding: "11px 0", background: DARK }}>
        <div style={{ display: "flex", whiteSpace: "nowrap", animation: "marquee 32s linear infinite", ...mono, fontSize: "11px", letterSpacing: "0.12em", color: ACCENT }}>
          {Array(3).fill(["HEALTH", "HOME", "PRODUCTIVITY", "FINANCE", "RELATIONSHIPS", "FOOD", "SLEEP", "FOCUS", "COOKING"]).flat().map((t, i) => (
            <span key={i} style={{ marginRight: "24px" }}>{t} ·</span>
          ))}
        </div>
      </div>

      {/* Sample cards */}
      <div ref={sampRef} style={{ maxWidth: "740px", margin: "0 auto", padding: "64px 40px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "28px" }}>
          <h2 style={{ ...serif, fontSize: "26px", fontWeight: 700, letterSpacing: "-0.02em", margin: 0 }}>Today's tidbits</h2>
          <span style={{ ...mono, fontSize: "11px", color: "#aaa" }}>{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span>
        </div>
        {SEED_TIDBITS.slice(0, 3).map(t => (
          <div key={t.id} style={{ background: "#fff", border: `1.5px solid ${BORDER}`, borderRadius: "2px", padding: "26px 30px", marginBottom: "12px" }}>
            <div style={{ marginBottom: "10px" }}><Tag topic={t.topic} type={t.type} /></div>
            <h3 style={{ ...serif, fontSize: "17px", fontWeight: 700, margin: "0 0 8px", color: DARK }}>{t.title}</h3>
            <p style={{ ...body, fontSize: "14px", color: MUTED, lineHeight: 1.65, margin: 0 }}>{t.body}</p>
          </div>
        ))}
        <div style={{ textAlign: "center", marginTop: "24px" }}>
          <Btn variant="ghost" onClick={() => setView("feed")} style={{ padding: "11px 32px" }}>See all tidbits →</Btn>
        </div>
      </div>

      {/* Pricing */}
      <div ref={pricRef} style={{ background: DARK, padding: "72px 40px" }}>
        <div style={{ maxWidth: "960px", margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: "44px" }}>
            <h2 style={{ ...serif, fontSize: "36px", fontWeight: 900, letterSpacing: "-0.02em", color: CREAM, margin: "0 0 12px" }}>Pick your pace</h2>
            <p style={{ ...body, fontSize: "15px", color: "#8a8480", margin: 0 }}>Start free. Upgrade when you feel it.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: "14px" }}>
            {PLANS.map(plan => <PricingCard key={plan.id} plan={plan} onSelect={() => setView("signup")} />)}
          </div>
        </div>
      </div>

      <div style={{ textAlign: "center", padding: "24px 40px", ...mono, fontSize: "11px", color: "#bbb", letterSpacing: "0.06em", borderTop: `1px solid ${BORDER}` }}>
        smaller things — a Tanchee product · {new Date().getFullYear()}
      </div>
    </div>
  );
}

function PricingCard({ plan, onSelect, compact = false }) {
  return (
    <div style={{ background: plan.highlight ? ACCENT : "#2a2724", border: plan.highlight ? "none" : "1px solid #3a3734", borderRadius: "2px", padding: compact ? "24px 20px" : "30px 22px", position: "relative" }}>
      {plan.highlight && <div style={{ position: "absolute", top: "-1px", right: "18px", background: CREAM, color: ACCENT, ...mono, fontSize: "9px", letterSpacing: "0.14em", padding: "3px 9px", textTransform: "uppercase", fontWeight: 600 }}>Popular</div>}
      <div style={{ ...mono, fontSize: "11px", letterSpacing: "0.12em", textTransform: "uppercase", color: plan.highlight ? "rgba(255,255,255,0.7)" : "#7a7470", marginBottom: "8px" }}>{plan.name}</div>
      <div style={{ marginBottom: "18px" }}>
        <span style={{ ...serif, fontSize: "34px", fontWeight: 900, color: plan.highlight ? "#fff" : CREAM }}>{plan.price}</span>
        <span style={{ ...mono, fontSize: "12px", color: plan.highlight ? "rgba(255,255,255,0.6)" : "#6a6460" }}>{plan.period}</span>
      </div>
      <ul style={{ listStyle: "none", padding: 0, margin: "0 0 20px" }}>
        {plan.features.map(f => (
          <li key={f} style={{ ...body, fontSize: "12px", color: plan.highlight ? "rgba(255,255,255,0.85)" : "#9a9490", marginBottom: "7px", paddingLeft: "14px", position: "relative" }}>
            <span style={{ position: "absolute", left: 0, color: plan.highlight ? "#fff" : ACCENT }}>·</span>{f}
          </li>
        ))}
      </ul>
      {!compact && (
        <button onClick={onSelect} style={{ width: "100%", padding: "9px", background: plan.highlight ? "#fff" : "transparent", color: plan.highlight ? ACCENT : CREAM, border: plan.highlight ? "none" : "1px solid #4a4744", borderRadius: "2px", ...mono, fontSize: "11px", letterSpacing: "0.06em", cursor: "pointer", fontWeight: 600 }}>
          {plan.name === "Free" ? "Start free" : `Get ${plan.name}`}
        </button>
      )}
    </div>
  );
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

function AuthPage({ mode, setView, onAuth }) {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const ref = useFadeIn(0, [mode]);

  const submit = () => {
    if (!email.includes("@")) { setErr("Enter a valid email."); return; }
    if (pass.length < 6) { setErr("Password must be at least 6 characters."); return; }
    // Simulate auth — accept "admin@tanchee.com" as admin
    onAuth({ email, isAdmin: email === "admin@tanchee.com", plan: "free" });
    setView(mode === "signup" ? "onboarding" : "feed");
  };

  return (
    <div style={{ maxWidth: "420px", margin: "0 auto", padding: "72px 24px" }}>
      <div ref={ref}>
        <h2 style={{ ...serif, fontSize: "30px", fontWeight: 900, letterSpacing: "-0.02em", marginBottom: "6px" }}>
          {mode === "signup" ? "Create your account" : "Welcome back"}
        </h2>
        <p style={{ ...body, fontSize: "14px", color: MUTED, marginBottom: "32px" }}>
          {mode === "signup" ? "Free to start. No card required." : "Sign in to your feed."}
        </p>
        <Input label="Email" value={email} onChange={setEmail} placeholder="you@example.com" type="email" />
        <Input label="Password" value={pass} onChange={setPass} placeholder="••••••••" type="password" />
        {err && <div style={{ ...mono, fontSize: "11px", color: "#c0392b", marginBottom: "12px" }}>{err}</div>}
        <Btn variant="accent" onClick={submit} style={{ width: "100%", padding: "12px", fontSize: "13px", marginBottom: "16px" }}>
          {mode === "signup" ? "Create account →" : "Sign in →"}
        </Btn>
        <div style={{ textAlign: "center", ...mono, fontSize: "11px", color: "#aaa" }}>
          {mode === "signup"
            ? <>Already have an account? <span onClick={() => setView("login")} style={{ color: ACCENT, cursor: "pointer" }}>Sign in</span></>
            : <>No account? <span onClick={() => setView("signup")} style={{ color: ACCENT, cursor: "pointer" }}>Sign up free</span></>
          }
        </div>
        {mode === "login" && (
          <div style={{ textAlign: "center", marginTop: "8px", ...mono, fontSize: "11px", color: "#aaa" }}>
            Try admin: <span style={{ color: ACCENT }}>admin@tanchee.com</span> / any 6+ char password
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Onboarding ───────────────────────────────────────────────────────────────

function Onboarding({ setView, onSavePrefs }) {
  const [selected, setSelected] = useState([]);
  const ref = useFadeIn(0, []);

  const toggle = (t) => setSelected(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);

  return (
    <div style={{ maxWidth: "580px", margin: "0 auto", padding: "64px 24px" }}>
      <div ref={ref}>
        <div style={{ ...mono, fontSize: "11px", letterSpacing: "0.12em", textTransform: "uppercase", color: ACCENT, marginBottom: "12px" }}>Step 1 of 1</div>
        <h2 style={{ ...serif, fontSize: "32px", fontWeight: 900, letterSpacing: "-0.02em", marginBottom: "10px" }}>What do you want to get better at?</h2>
        <p style={{ ...body, fontSize: "15px", color: MUTED, marginBottom: "32px" }}>Pick as many as you like. Your feed will be weighted toward these.</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "36px" }}>
          {ALL_TOPICS.map(t => {
            const on = selected.includes(t);
            return (
              <button key={t} onClick={() => toggle(t)} style={{ padding: "10px 20px", borderRadius: "2px", ...mono, fontSize: "12px", letterSpacing: "0.06em", cursor: "pointer", background: on ? DARK : "#fff", color: on ? CREAM : DARK, border: `1.5px solid ${on ? DARK : BORDER}`, transition: "all 0.15s" }}>{t}</button>
            );
          })}
        </div>
        <Btn variant="accent" onClick={() => { onSavePrefs(selected); setView("feed"); }} style={{ padding: "13px 36px", fontSize: "13px" }} disabled={selected.length === 0}>
          Start my feed →
        </Btn>
        <div style={{ ...mono, fontSize: "11px", color: "#bbb", marginTop: "12px", letterSpacing: "0.06em" }}>
          {selected.length === 0 ? "Select at least one topic" : `${selected.length} topic${selected.length > 1 ? "s" : ""} selected`}
        </div>
      </div>
    </div>
  );
}

// ─── Feed ─────────────────────────────────────────────────────────────────────

function Feed({ user, tidbits, onDone, onSave, onSkip, setView, showToast }) {
  const [activeTopic, setActiveTopic] = useState("All");
  const plan = PLANS.find(p => p.id === (user?.plan || "free"));
  const userTopics = user?.topics || [];
  const filterTopics = ["All", ...(userTopics.length > 0 ? userTopics : ALL_TOPICS)];

  const visible = tidbits
    .filter(t => t.status === "published")
    .filter(t => !t.done)
    .filter(t => activeTopic === "All" || t.topic === activeTopic)
    .slice(0, plan.daily);

  const doneToday = tidbits.filter(t => t.done).length;

  return (
    <div style={{ maxWidth: "680px", margin: "0 auto", padding: "48px 24px" }}>
      {/* Header row */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "28px" }}>
        <div>
          <h2 style={{ ...serif, fontSize: "24px", fontWeight: 700, margin: "0 0 4px", letterSpacing: "-0.02em" }}>Your feed</h2>
          <span style={{ ...mono, fontSize: "11px", color: "#aaa", letterSpacing: "0.06em" }}>{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ ...mono, fontSize: "11px", color: "#aaa", letterSpacing: "0.06em" }}>{doneToday} done today</div>
          <div style={{ ...mono, fontSize: "11px", color: ACCENT, letterSpacing: "0.06em", marginTop: "2px", textTransform: "uppercase" }}>{plan.name} plan</div>
        </div>
      </div>

      {/* Topic filter */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "28px" }}>
        {filterTopics.map(t => (
          <button key={t} onClick={() => setActiveTopic(t)} style={{ padding: "6px 14px", borderRadius: "2px", ...mono, fontSize: "11px", letterSpacing: "0.06em", cursor: "pointer", background: activeTopic === t ? DARK : "transparent", color: activeTopic === t ? CREAM : "#6a6460", border: `1.5px solid ${activeTopic === t ? DARK : "#ddd"}`, transition: "all 0.15s" }}>{t}</button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div style={{ textAlign: "center", padding: "80px 0" }}>
          <div style={{ ...serif, fontSize: "22px", color: "#bbb", fontStyle: "italic", marginBottom: "16px" }}>You're all caught up.</div>
          <div style={{ ...mono, fontSize: "11px", color: "#ccc", letterSpacing: "0.06em" }}>Check back tomorrow for new tidbits.</div>
        </div>
      ) : (
        <>
          <div style={{ ...mono, fontSize: "11px", color: "#aaa", letterSpacing: "0.06em", marginBottom: "18px" }}>{visible.length} remaining</div>
          {visible.map(t => (
            <FeedCard key={t.id} tidbit={t}
              onDone={() => { onDone(t.id); showToast("Marked as done ✓"); }}
              onSave={() => { onSave(t.id); showToast("Saved ↓"); }}
              onSkip={() => { onSkip(t.id); showToast("Skipped"); }}
            />
          ))}
        </>
      )}

      {/* Upgrade nudge */}
      {(!user || user.plan === "free") && (
        <div style={{ marginTop: "36px", background: DARK, borderRadius: "2px", padding: "26px 28px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "14px" }}>
          <div>
            <div style={{ ...mono, fontSize: "10px", letterSpacing: "0.12em", color: ACCENT, marginBottom: "6px" }}>FREE PLAN · 1 TIDBIT/DAY</div>
            <div style={{ ...serif, fontSize: "16px", fontWeight: 700, color: CREAM }}>Want 5× more every day?</div>
          </div>
          <Btn variant="accent" onClick={() => setView("upgrade")}>Upgrade to Spark →</Btn>
        </div>
      )}
    </div>
  );
}

function FeedCard({ tidbit, onDone, onSave, onSkip }) {
  const [leaving, setLeaving] = useState(false);
  const act = fn => { setLeaving(true); setTimeout(fn, 320); };
  return (
    <div style={{ background: "#fff", border: `1.5px solid ${BORDER}`, borderRadius: "2px", padding: "28px 32px 24px", marginBottom: "16px", opacity: leaving ? 0 : 1, transform: leaving ? "translateX(20px)" : "translateX(0)", transition: "opacity 0.32s ease, transform 0.32s ease" }}>
      <div style={{ marginBottom: "12px" }}><Tag topic={tidbit.topic} type={tidbit.type} /></div>
      <h3 style={{ ...serif, fontSize: "19px", fontWeight: 700, color: DARK, margin: "0 0 10px", lineHeight: 1.3, letterSpacing: "-0.01em" }}>{tidbit.title}</h3>
      <p style={{ ...body, fontSize: "15px", color: "#5a5450", lineHeight: 1.7, margin: "0 0 22px" }}>{tidbit.body}</p>
      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
        <Btn variant="primary" small onClick={() => act(onDone)}>✓ Done it</Btn>
        <Btn variant="ghost" small onClick={() => act(onSave)}>↓ Save</Btn>
        <button onClick={() => act(onSkip)} style={{ marginLeft: "auto", ...mono, fontSize: "11px", color: "#ccc", background: "none", border: "none", cursor: "pointer", letterSpacing: "0.06em" }}>Skip →</button>
      </div>
    </div>
  );
}

// ─── Upgrade / Payment ────────────────────────────────────────────────────────

function UpgradePage({ user, onUpgrade, setView }) {
  const [selectedPlan, setSelectedPlan] = useState("spark");
  const [step, setStep] = useState("plans"); // plans | checkout | success
  const [card, setCard] = useState({ name: "", number: "", expiry: "", cvc: "" });
  const [processing, setProcessing] = useState(false);
  const ref = useFadeIn(0, [step]);

  const chosen = PLANS.find(p => p.id === selectedPlan);

  const pay = () => {
    if (!card.name || card.number.length < 16 || card.expiry.length < 5 || card.cvc.length < 3) return;
    setProcessing(true);
    setTimeout(() => { setProcessing(false); setStep("success"); onUpgrade(selectedPlan); }, 1800);
  };

  if (step === "success") return (
    <div style={{ maxWidth: "480px", margin: "0 auto", padding: "80px 24px", textAlign: "center" }}>
      <div ref={ref}>
        <div style={{ fontSize: "48px", marginBottom: "20px" }}>✓</div>
        <h2 style={{ ...serif, fontSize: "28px", fontWeight: 900, letterSpacing: "-0.02em", marginBottom: "10px" }}>You're on {chosen.name}.</h2>
        <p style={{ ...body, fontSize: "15px", color: MUTED, marginBottom: "28px" }}>Your feed is now unlocked. Enjoy {chosen.daily === 999 ? "unlimited" : chosen.daily} tidbits a day.</p>
        <Btn variant="accent" onClick={() => setView("feed")} style={{ padding: "12px 32px", fontSize: "13px" }}>Go to my feed →</Btn>
      </div>
    </div>
  );

  if (step === "checkout") return (
    <div style={{ maxWidth: "480px", margin: "0 auto", padding: "64px 24px" }}>
      <div ref={ref}>
        <button onClick={() => setStep("plans")} style={{ ...mono, fontSize: "11px", color: MUTED, background: "none", border: "none", cursor: "pointer", marginBottom: "24px", letterSpacing: "0.06em" }}>← Back</button>
        <h2 style={{ ...serif, fontSize: "26px", fontWeight: 900, letterSpacing: "-0.02em", marginBottom: "6px" }}>Checkout</h2>
        <div style={{ ...mono, fontSize: "12px", color: ACCENT, letterSpacing: "0.08em", marginBottom: "28px" }}>{chosen.name} — {chosen.price}{chosen.period}</div>
        <Input label="Cardholder name" value={card.name} onChange={v => setCard(c => ({ ...c, name: v }))} placeholder="Jane Smith" />
        <Input label="Card number" value={card.number} onChange={v => setCard(c => ({ ...c, number: v.replace(/\D/g, "").slice(0, 16) }))} placeholder="1234 5678 9012 3456" />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
          <Input label="Expiry" value={card.expiry} onChange={v => setCard(c => ({ ...c, expiry: v }))} placeholder="MM/YY" />
          <Input label="CVC" value={card.cvc} onChange={v => setCard(c => ({ ...c, cvc: v.slice(0, 4) }))} placeholder="123" />
        </div>
        <div style={{ background: "#f5f2ef", borderRadius: "2px", padding: "12px 16px", ...mono, fontSize: "11px", color: MUTED, letterSpacing: "0.06em", marginBottom: "20px" }}>
          🔒 This is a UI demo — no real payment is processed.
        </div>
        <Btn variant="accent" onClick={pay} disabled={processing} style={{ width: "100%", padding: "13px", fontSize: "13px" }}>
          {processing ? "Processing..." : `Pay ${chosen.price}/mo →`}
        </Btn>
      </div>
    </div>
  );

  return (
    <div style={{ maxWidth: "760px", margin: "0 auto", padding: "64px 24px" }}>
      <div ref={ref}>
        <h2 style={{ ...serif, fontSize: "32px", fontWeight: 900, letterSpacing: "-0.02em", marginBottom: "6px" }}>Upgrade your feed</h2>
        <p style={{ ...body, fontSize: "15px", color: MUTED, marginBottom: "36px" }}>More tidbits. Smarter personalization. Pick your plan.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "12px", marginBottom: "32px" }}>
          {PLANS.filter(p => p.id !== "free").map(plan => (
            <div key={plan.id} onClick={() => setSelectedPlan(plan.id)} style={{ cursor: "pointer", border: `2px solid ${selectedPlan === plan.id ? ACCENT : BORDER}`, borderRadius: "2px", padding: "20px 16px", background: selectedPlan === plan.id ? "#fff8f2" : "#fff", transition: "all 0.15s" }}>
              <div style={{ ...mono, fontSize: "10px", letterSpacing: "0.12em", textTransform: "uppercase", color: ACCENT, marginBottom: "6px" }}>{plan.name}</div>
              <div style={{ ...serif, fontSize: "26px", fontWeight: 900, marginBottom: "6px" }}>{plan.price}<span style={{ ...mono, fontSize: "12px", color: MUTED }}>{plan.period}</span></div>
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {plan.features.map(f => <li key={f} style={{ ...body, fontSize: "12px", color: MUTED, marginBottom: "5px", paddingLeft: "12px", position: "relative" }}><span style={{ position: "absolute", left: 0, color: ACCENT }}>·</span>{f}</li>)}
              </ul>
            </div>
          ))}
        </div>
        <Btn variant="accent" onClick={() => setStep("checkout")} style={{ padding: "13px 36px", fontSize: "13px" }}>
          Continue with {chosen.name} →
        </Btn>
      </div>
    </div>
  );
}

// ─── Admin Panel ──────────────────────────────────────────────────────────────

function Admin({ tidbits, setTidbits, showToast }) {
  const [adminTab, setAdminTab] = useState("tidbits"); // tidbits | new | stats
  const [editingId, setEditingId] = useState(null);
  const [filterStatus, setFilterStatus] = useState("all");
  const [aiLoading, setAiLoading] = useState(false);

  const blank = { title: "", body: "", topic: ALL_TOPICS[0], type: "How-To", status: "draft" };
  const [form, setForm] = useState(blank);

  const published = tidbits.filter(t => t.status === "published").length;
  const drafts = tidbits.filter(t => t.status === "draft").length;

  const saveNew = () => {
    if (!form.title || !form.body) { showToast("Title and body required"); return; }
    if (editingId) {
      setTidbits(prev => prev.map(t => t.id === editingId ? { ...t, ...form } : t));
      showToast("Tidbit updated ✓");
      setEditingId(null);
    } else {
      setTidbits(prev => [...prev, { ...form, id: Date.now(), saved: false, done: false, createdAt: new Date().toISOString().slice(0, 10) }]);
      showToast("Tidbit added ✓");
    }
    setForm(blank);
    setAdminTab("tidbits");
  };

  const startEdit = (t) => { setForm({ title: t.title, body: t.body, topic: t.topic, type: t.type, status: t.status }); setEditingId(t.id); setAdminTab("new"); };
  const deleteTidbit = id => { setTidbits(prev => prev.filter(t => t.id !== id)); showToast("Deleted"); };
  const toggleStatus = id => setTidbits(prev => prev.map(t => t.id === id ? { ...t, status: t.status === "published" ? "draft" : "published" } : t));

  const generateWithAI = async () => {
    if (!form.topic) return;
    setAiLoading(true);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          messages: [{
            role: "user",
            content: `Generate a single actionable "tidbit" for the topic: "${form.topic}". Type should be: "${form.type}".

A tidbit is a small, specific, immediately useful piece of knowledge that fits in 1–2 mobile phone screens (max ~60 words for the body).

Respond ONLY with valid JSON, no markdown, no preamble:
{"title": "short punchy title under 10 words", "body": "concrete actionable explanation, 2-4 sentences, specific and practical"}`
          }]
        })
      });
      const data = await res.json();
      const raw = data.content.find(b => b.type === "text")?.text || "";
      const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim());
      setForm(f => ({ ...f, title: parsed.title, body: parsed.body }));
      showToast("AI generated a draft ✓");
    } catch {
      showToast("AI generation failed — try again");
    }
    setAiLoading(false);
  };

  const visible = tidbits.filter(t => filterStatus === "all" || t.status === filterStatus);

  const tabStyle = (active) => ({ ...mono, fontSize: "11px", letterSpacing: "0.1em", textTransform: "uppercase", padding: "8px 18px", cursor: "pointer", background: active ? DARK : "transparent", color: active ? CREAM : MUTED, border: `1px solid ${active ? DARK : BORDER}`, borderRadius: "2px", transition: "all 0.15s" });

  return (
    <div style={{ maxWidth: "960px", margin: "0 auto", padding: "40px 24px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "32px", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <div style={{ ...mono, fontSize: "10px", letterSpacing: "0.14em", textTransform: "uppercase", color: ACCENT, marginBottom: "6px" }}>Admin Panel</div>
          <h2 style={{ ...serif, fontSize: "28px", fontWeight: 900, letterSpacing: "-0.02em", margin: 0 }}>Content Studio</h2>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          {["tidbits", "new", "stats"].map(t => <button key={t} onClick={() => { setAdminTab(t); if (t !== "new") { setEditingId(null); setForm(blank); } }} style={tabStyle(adminTab === t)}>{t === "new" ? (editingId ? "Edit" : "+ New") : t}</button>)}
        </div>
      </div>

      {adminTab === "stats" && (
        <AdminStats tidbits={tidbits} published={published} drafts={drafts} />
      )}

      {adminTab === "tidbits" && (
        <div>
          <div style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
            {["all", "published", "draft"].map(s => (
              <button key={s} onClick={() => setFilterStatus(s)} style={{ ...tabStyle(filterStatus === s), textTransform: "capitalize", fontSize: "10px" }}>{s} {s === "all" ? `(${tidbits.length})` : s === "published" ? `(${published})` : `(${drafts})`}</button>
            ))}
          </div>
          <div style={{ border: `1px solid ${BORDER}`, borderRadius: "2px", overflow: "hidden" }}>
            {visible.map((t, i) => (
              <div key={t.id} style={{ display: "flex", alignItems: "flex-start", gap: "16px", padding: "16px 20px", borderBottom: i < visible.length - 1 ? `1px solid ${BORDER}` : "none", background: "#fff" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", gap: "8px", marginBottom: "4px", alignItems: "center", flexWrap: "wrap" }}>
                    <Tag topic={t.topic} type={t.type} />
                    <span style={{ ...mono, fontSize: "9px", letterSpacing: "0.1em", textTransform: "uppercase", padding: "2px 7px", borderRadius: "2px", background: t.status === "published" ? "#e8f4e8" : "#f5f5f5", color: t.status === "published" ? "#2a6b2a" : "#888" }}>{t.status}</span>
                  </div>
                  <div style={{ ...serif, fontSize: "15px", fontWeight: 700, color: DARK, marginBottom: "2px" }}>{t.title}</div>
                  <div style={{ ...body, fontSize: "12px", color: MUTED, lineHeight: 1.5, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{t.body}</div>
                </div>
                <div style={{ display: "flex", gap: "6px", flexShrink: 0, marginTop: "4px" }}>
                  <Btn variant="ghost" small onClick={() => toggleStatus(t.id)}>{t.status === "published" ? "Unpublish" : "Publish"}</Btn>
                  <Btn variant="ghost" small onClick={() => startEdit(t)}>Edit</Btn>
                  <Btn variant="danger" small onClick={() => deleteTidbit(t.id)}>✕</Btn>
                </div>
              </div>
            ))}
            {visible.length === 0 && <div style={{ padding: "40px", textAlign: "center", ...mono, fontSize: "12px", color: "#ccc" }}>No tidbits in this filter.</div>}
          </div>
        </div>
      )}

      {adminTab === "new" && (
        <div style={{ maxWidth: "600px" }}>
          <div style={{ display: "flex", gap: "12px", marginBottom: "24px", flexWrap: "wrap" }}>
            <Select label="Topic" value={form.topic} onChange={v => setForm(f => ({ ...f, topic: v }))} options={ALL_TOPICS} />
            <div style={{ flex: 1, minWidth: "140px" }}>
              <Select label="Type" value={form.type} onChange={v => setForm(f => ({ ...f, type: v }))} options={Object.keys(TYPE_META)} />
            </div>
            <div style={{ flex: 1, minWidth: "140px" }}>
              <Select label="Status" value={form.status} onChange={v => setForm(f => ({ ...f, status: v }))} options={["draft", "published"]} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <label style={{ ...mono, fontSize: "10px", letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED }}>Title</label>
            <button onClick={generateWithAI} disabled={aiLoading} style={{ ...mono, fontSize: "10px", letterSpacing: "0.08em", textTransform: "uppercase", background: aiLoading ? "#f0f0f0" : "#fff8f2", color: aiLoading ? "#aaa" : ACCENT, border: `1px solid ${aiLoading ? BORDER : ACCENT}`, padding: "4px 12px", borderRadius: "2px", cursor: aiLoading ? "not-allowed" : "pointer" }}>
              {aiLoading ? "Generating..." : "✦ AI Generate"}
            </button>
          </div>
          <Input value={form.title} onChange={v => setForm(f => ({ ...f, title: v }))} placeholder="Short punchy title..." />
          <Input label="Body" value={form.body} onChange={v => setForm(f => ({ ...f, body: v }))} placeholder="The actionable insight — keep it under 60 words..." multiline />
          {form.title && form.body && (
            <div style={{ marginBottom: "20px" }}>
              <div style={{ ...mono, fontSize: "10px", letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED, marginBottom: "10px" }}>Preview</div>
              <div style={{ background: "#fff", border: `1.5px solid ${BORDER}`, borderRadius: "2px", padding: "22px 26px" }}>
                <div style={{ marginBottom: "10px" }}><Tag topic={form.topic} type={form.type} /></div>
                <h3 style={{ ...serif, fontSize: "18px", fontWeight: 700, color: DARK, margin: "0 0 8px" }}>{form.title}</h3>
                <p style={{ ...body, fontSize: "14px", color: MUTED, lineHeight: 1.65, margin: 0 }}>{form.body}</p>
              </div>
            </div>
          )}
          <div style={{ display: "flex", gap: "10px" }}>
            <Btn variant="accent" onClick={saveNew}>{editingId ? "Save changes" : "Add tidbit"}</Btn>
            <Btn variant="ghost" onClick={() => { setForm(blank); setEditingId(null); setAdminTab("tidbits"); }}>Cancel</Btn>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminStats({ tidbits, published, drafts }) {
  const topicCounts = ALL_TOPICS.map(t => ({ topic: t, count: tidbits.filter(x => x.topic === t).length })).sort((a, b) => b.count - a.count);
  const typeCounts = Object.keys(TYPE_META).map(t => ({ type: t, count: tidbits.filter(x => x.type === t).length }));
  const maxCount = Math.max(...topicCounts.map(t => t.count), 1);

  return (
    <div>
      {/* Stat cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "14px", marginBottom: "36px" }}>
        {[
          { label: "Total tidbits", value: tidbits.length },
          { label: "Published", value: published, color: "#2a6b2a" },
          { label: "Drafts", value: drafts },
          { label: "Topics covered", value: [...new Set(tidbits.map(t => t.topic))].length },
        ].map(s => (
          <div key={s.label} style={{ background: "#fff", border: `1.5px solid ${BORDER}`, borderRadius: "2px", padding: "20px 22px" }}>
            <div style={{ ...mono, fontSize: "10px", letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED, marginBottom: "8px" }}>{s.label}</div>
            <div style={{ ...serif, fontSize: "36px", fontWeight: 900, color: s.color || DARK }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Topic distribution */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px", flexWrap: "wrap" }}>
        <div style={{ background: "#fff", border: `1.5px solid ${BORDER}`, borderRadius: "2px", padding: "22px 24px" }}>
          <div style={{ ...mono, fontSize: "10px", letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED, marginBottom: "18px" }}>Tidbits by topic</div>
          {topicCounts.map(({ topic, count }) => (
            <div key={topic} style={{ marginBottom: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ ...mono, fontSize: "11px", color: DARK }}>{topic}</span>
                <span style={{ ...mono, fontSize: "11px", color: MUTED }}>{count}</span>
              </div>
              <div style={{ height: "4px", background: BORDER, borderRadius: "2px", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${(count / maxCount) * 100}%`, background: ACCENT, borderRadius: "2px", transition: "width 0.5s ease" }} />
              </div>
            </div>
          ))}
        </div>
        <div style={{ background: "#fff", border: `1.5px solid ${BORDER}`, borderRadius: "2px", padding: "22px 24px" }}>
          <div style={{ ...mono, fontSize: "10px", letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED, marginBottom: "18px" }}>Tidbits by type</div>
          {typeCounts.map(({ type, count }) => {
            const m = TYPE_META[type];
            return (
              <div key={type} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <span style={{ ...mono, fontSize: "10px", letterSpacing: "0.08em", textTransform: "uppercase", padding: "3px 10px", borderRadius: "2px", background: m.bg, color: m.text, fontWeight: 600 }}>{type}</span>
                <span style={{ ...serif, fontSize: "22px", fontWeight: 700, color: DARK }}>{count}</span>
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
  const [view, setView] = useState("landing");
  const [user, setUser] = useState(null);
  const [tidbits, setTidbits] = useState(SEED_TIDBITS.map(t => ({ ...t, done: false, saved: false })));
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  }, []);

  const handleAuth = (u) => setUser(u);
  const handleLogout = () => { setUser(null); setView("landing"); };
  const handleSavePrefs = (topics) => setUser(u => ({ ...u, topics }));
  const handleUpgrade = (planId) => setUser(u => ({ ...u, plan: planId }));

  const handleDone = (id) => setTidbits(prev => prev.map(t => t.id === id ? { ...t, done: true } : t));
  const handleSave = (id) => setTidbits(prev => prev.map(t => t.id === id ? { ...t, saved: true, done: true } : t));
  const handleSkip = (id) => setTidbits(prev => prev.map(t => t.id === id ? { ...t, done: true } : t));

  // Guard admin
  useEffect(() => { if (view === "admin" && (!user || !user.isAdmin)) setView("login"); }, [view, user]);

  return (
    <div style={{ fontFamily: "'Lora', serif", background: CREAM, minHeight: "100vh", color: DARK }}>
      <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,700;0,900;1,700&family=Lora:wght@400;500&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet" />
      <style>{`
        @keyframes fadeSlide { from { opacity:0; transform:translate(-50%,-8px); } to { opacity:1; transform:translate(-50%,0); } }
        @keyframes marquee { from { transform:translateX(0); } to { transform:translateX(-50%); } }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: ${CREAM}; }
        button { transition: filter 0.15s; }
        button:hover:not(:disabled) { filter: brightness(0.88); }
        textarea { font-family: 'Lora', serif !important; }
      `}</style>

      <Toast msg={toast} />
      <Nav view={view} setView={setView} user={user} onLogout={handleLogout} />

      {view === "landing"    && <Landing setView={setView} />}
      {view === "signup"     && <AuthPage mode="signup" setView={setView} onAuth={handleAuth} />}
      {view === "login"      && <AuthPage mode="login"  setView={setView} onAuth={handleAuth} />}
      {view === "onboarding" && <Onboarding setView={setView} onSavePrefs={handleSavePrefs} />}
      {view === "feed"       && <Feed user={user} tidbits={tidbits} onDone={handleDone} onSave={handleSave} onSkip={handleSkip} setView={setView} showToast={showToast} />}
      {view === "upgrade"    && <UpgradePage user={user} onUpgrade={handleUpgrade} setView={setView} />}
      {view === "admin"      && <Admin tidbits={tidbits} setTidbits={setTidbits} showToast={showToast} />}
    </div>
  );
}
