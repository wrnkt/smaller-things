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
  listSources:    ()         => get("/ingest/sources"),
  createSource:   (data)     => post("/ingest/sources", data),
  updateSource:   (id, data) => patch(`/ingest/sources/${id}`, data),
  deleteSource:   (id)       => del(`/ingest/sources/${id}`),
  runSource:      (id)       => post(`/ingest/sources/${id}/run`),
  listJobs:       (sourceId) => get(`/ingest/jobs${sourceId ? `?source_id=${sourceId}` : ""}`),
  getJob:         (id)       => get(`/ingest/jobs/${id}`),
  listCandidates: (jobId)    => get(`/ingest/candidates/${jobId}`),
};

export const SOURCE_TYPES = [
  "reddit", "youtube", "book", "rss",
  "instagram", "podcast", "twitter", "substack", "hn", "wikipedia",
];

export const SOURCE_TYPE_LABELS = {
  reddit:    "Reddit",
  youtube:   "YouTube",
  book:      "Book (PDF/EPUB)",
  rss:       "RSS / Newsletter",
  instagram: "Instagram Reels",
  podcast:   "Podcast",
  twitter:   "Twitter / X",
  substack:  "Substack",
  hn:        "Hacker News",
  wikipedia: "Wikipedia",
};

export const SOURCE_TYPE_ICONS = {
  reddit:    "🟠",
  youtube:   "🔴",
  book:      "📚",
  rss:       "📡",
  instagram: "📸",
  podcast:   "🎙",
  twitter:   "𝕏",
  substack:  "✉️",
  hn:        "🟡",
  wikipedia: "📖",
};

export const DEFAULT_CONFIGS = {
  reddit: {
    subreddit: "productivity", sort: "top", time_filter: "week",
    min_score: 200, limit: 50, include_comments: true, max_comments_per_post: 5,
  },
  youtube: {
    channel_id: "", channel_name: "", max_videos: 5, language: "en",
  },
  book: {
    file_path: "", format: "epub", title: "", author: "",
  },
  rss: {
    url: "", max_items: 20, min_content_words: 50, since_days: 30,
  },
  instagram: {
    urls: [], profile: "", max_reels: 5, cookies_file: "",
  },
  podcast: {
    rss_url: "", max_episodes: 5, mode: "show_notes",
    min_notes_words: 100, whisper_model: "tiny",
  },
  twitter: {
    mode: "accounts", accounts: [], urls: [],
    max_tweets: 10, min_length: 80, nitter_instance: "",
  },
  substack: {
    publication: "", custom_domain: "", max_posts: 10,
    min_words: 150, since_days: 60, full_content: false,
  },
  hn: {
    type: "top", search_query: "", min_points: 100,
    limit: 30, include_comments: true, min_comment_points: 20,
    max_comments_per_story: 5,
  },
  wikipedia: {
    mode: "did_you_know", categories: [], articles: [],
    max_items: 20, language: "en", chunk_words: 150,
  },
};

export const SUGGESTED_SUBREDDITS = [
  { name: "r/productivity",        topics: ["Productivity"] },
  { name: "r/lifehacks",           topics: ["Home", "Productivity"] },
  { name: "r/EatCheapAndHealthy",  topics: ["Food", "Finance"] },
  { name: "r/personalfinance",     topics: ["Finance"] },
  { name: "r/sleep",               topics: ["Sleep"] },
  { name: "r/fitness",             topics: ["Health"] },
  { name: "r/relationship_advice", topics: ["Relationships"] },
  { name: "r/cookingforbeginners", topics: ["Cooking", "Food"] },
  { name: "r/GetMotivated",        topics: ["Productivity", "Health"] },
  { name: "r/selfimprovement",     topics: ["Productivity", "Health"] },
];

export const SUGGESTED_PODCASTS = [
  { name: "Huberman Lab",     rss: "https://feeds.megaphone.fm/hubermanlab",             topics: ["Health", "Sleep", "Focus"] },
  { name: "Lex Fridman",      rss: "https://lexfridman.com/feed/podcast/",               topics: ["Productivity"] },
  { name: "Tim Ferriss Show", rss: "https://rss.art19.com/tim-ferriss-show",             topics: ["Productivity", "Health"] },
  { name: "Hidden Brain",     rss: "https://feeds.npr.org/510308/podcast.xml",           topics: ["Relationships", "Health"] },
  { name: "Freakonomics",     rss: "https://feeds.simplecast.com/Y8lFbOT4",             topics: ["Finance", "Productivity"] },
  { name: "How I Built This", rss: "https://feeds.npr.org/510313/podcast.xml",           topics: ["Productivity"] },
];

export const SUGGESTED_SUBSTACKS = [
  { name: "James Clear",   publication: "jamesclear",       topics: ["Productivity", "Health"] },
  { name: "Morgan Housel", publication: "morganhousel",     topics: ["Finance"] },
  { name: "Farnam Street", custom_domain: "fs.blog",        topics: ["Productivity"] },
  { name: "Lenny's Newsletter", publication: "lennys-newsletter", topics: ["Productivity"] },
];

export const SUGGESTED_TWITTER = [
  { name: "Naval Ravikant", accounts: ["naval"],        topics: ["Finance", "Productivity"] },
  { name: "Huberman",       accounts: ["hubermanlab"],  topics: ["Health", "Sleep"] },
  { name: "Paul Graham",    accounts: ["paulg"],        topics: ["Productivity"] },
  { name: "Morgan Housel",  accounts: ["morganhousel"], topics: ["Finance"] },
];

export const SUGGESTED_WIKIPEDIA = [
  { name: "Health & Nutrition", mode: "category", categories: ["Health", "Nutrition"], topics: ["Health"] },
  { name: "Personal Finance",   mode: "category", categories: ["Personal_finance"],    topics: ["Finance"] },
  { name: "Did You Know",       mode: "did_you_know",                                  topics: [] },
  { name: "Sleep Science",      mode: "articles",  articles: ["Sleep", "Circadian_rhythm", "Sleep_hygiene"], topics: ["Sleep"] },
];
