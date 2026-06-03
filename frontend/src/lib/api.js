/**
 * api.js — Smaller Things API client
 *
 * All fetch calls go through here. The BASE_URL proxies to the FastAPI
 * backend via Vite's dev proxy (/api → http://localhost:8000).
 * In production set VITE_API_URL to your Render backend URL.
 */

const BASE = import.meta.env.VITE_API_URL || "/api";

// ─── Token storage ─────────────────────────────────────────────────────────

export const token = {
  get: ()        => localStorage.getItem("st_token"),
  set: (t)       => localStorage.setItem("st_token", t),
  clear: ()      => localStorage.removeItem("st_token"),
};

// ─── Core fetch wrapper ────────────────────────────────────────────────────

async function req(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  const t = token.get();
  if (t) headers["Authorization"] = `Bearer ${t}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const msg = data?.detail || data?.message || `HTTP ${res.status}`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }

  return data;
}

const get    = (path)        => req("GET",    path);
const post   = (path, body)  => req("POST",   path, body);
const patch  = (path, body)  => req("PATCH",  path, body);
const del    = (path)        => req("DELETE", path);

// ─── Auth ──────────────────────────────────────────────────────────────────

export const auth = {
  async signup(email, password) {
    const data = await post("/auth/signup", { email, password });
    token.set(data.access_token);
    return data.user;
  },

  async login(email, password) {
    const data = await post("/auth/login", { email, password });
    token.set(data.access_token);
    return data.user;
  },

  logout() {
    token.clear();
  },

  async me() {
    return get("/users/me");
  },
};

// ─── User ──────────────────────────────────────────────────────────────────

export const users = {
  updateTopics(topics) {
    return patch("/users/me/topics", { topics });
  },
};

// ─── Feed ──────────────────────────────────────────────────────────────────

export const feed = {
  get() {
    return get("/feed/");
  },

  action(tidbitId, action) {
    // action: "done" | "saved" | "skipped"
    return post(`/feed/${tidbitId}/action`, { action });
  },
};

// ─── Tidbits (admin) ───────────────────────────────────────────────────────

export const tidbits = {
  list(status, topic) {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (topic)  params.set("topic",  topic);
    const qs = params.toString();
    return get(`/tidbits/${qs ? "?" + qs : ""}`);
  },

  create(data) {
    return post("/tidbits/", data);
  },

  update(id, data) {
    return patch(`/tidbits/${id}`, data);
  },

  delete(id) {
    return del(`/tidbits/${id}`);
  },
};

// ─── AI generation (admin) ────────────────────────────────────────────────

export const ai = {
  generate(topic, type) {
    return post("/admin/generate", { topic, type });
  },
};

// ─── Payments ─────────────────────────────────────────────────────────────

export const payments = {
  async checkout(plan) {
    const data = await post("/payments/checkout", { plan });
    // data.url is a Stripe Checkout URL — redirect to it
    if (data?.url) window.location.href = data.url;
    return data;
  },
};

// ─── Health ────────────────────────────────────────────────────────────────

export const health = {
  check() {
    return get("/health");
  },
};
