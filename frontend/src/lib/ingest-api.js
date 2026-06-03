/**
 * lib/ingest-api.js — Ingest source + job management API calls
 */

const BASE = import.meta.env.VITE_API_URL || "/api";

async function req(method, path, body) {
  const headers = { "Content-Type": "application/json" };
  const t = localStorage.getItem("st_token");
  if (t) headers["Authorization"] = `Bearer ${t}`;
  const res = await fetch(`${BASE}${path}`, {
    method, headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail || `HTTP ${res.status}`);
  return data;
}

const get   = p     => req("GET",    p);
const post  = (p,b) => req("POST",   p, b);
const patch = (p,b) => req("PATCH",  p, b);
const del   = p     => req("DELETE", p);

export const ingestApi = {
  // Sources
  listSources:          ()          => get("/ingest/sources"),
  createSource:         (data)      => post("/ingest/sources", data),
  updateSource:         (id, data)  => patch(`/ingest/sources/${id}`, data),
  deleteSource:         (id)        => del(`/ingest/sources/${id}`),
  runSource:            (id)        => post(`/ingest/sources/${id}/run`),

  // Jobs
  listJobs:             (sourceId)  => get(`/ingest/jobs${sourceId ? `?source_id=${sourceId}` : ""}`),
  getJob:               (id)        => get(`/ingest/jobs/${id}`),
  listCandidates:       (jobId)     => get(`/ingest/candidates/${jobId}`),
};

export const SOURCE_TYPES = ["reddit", "youtube", "book", "rss", "hn"];

export const SOURCE_TYPE_LABELS = {
  reddit:  "Reddit",
  youtube: "YouTube",
  book:    "Book (PDF/EPUB)",
  rss:     "RSS / Newsletter",
  hn:      "Hacker News",
};

export const DEFAULT_CONFIGS = {
  reddit: {
    subreddit: "productivity",
    sort: "top",
    time_filter: "week",
    min_score: 200,
    limit: 50,
    include_comments: true,
    max_comments_per_post: 5,
  },
  youtube: {
    channel_id: "",
    channel_name: "",
    max_videos: 5,
    language: "en",
  },
  book: {
    file_path: "",
    format: "epub",
    title: "",
    author: "",
  },
  rss: {
    url: "",
    max_items: 20,
  },
  hn: {
    type: "top",
    min_points: 100,
    limit: 30,
  },
};

// Suggested Reddit sources
export const SUGGESTED_SUBREDDITS = [
  { name: "r/productivity",          topics: ["Productivity"] },
  { name: "r/lifehacks",             topics: ["Home", "Productivity"] },
  { name: "r/EatCheapAndHealthy",    topics: ["Food", "Finance"] },
  { name: "r/personalfinance",       topics: ["Finance"] },
  { name: "r/sleep",                 topics: ["Sleep"] },
  { name: "r/fitness",               topics: ["Health"] },
  { name: "r/relationship_advice",   topics: ["Relationships"] },
  { name: "r/cookingforbeginners",   topics: ["Cooking", "Food"] },
  { name: "r/GetMotivated",          topics: ["Productivity", "Health"] },
  { name: "r/selfimprovement",       topics: ["Productivity", "Health"] },
];
