# Smaller Things — Ingest Sources Master List

## Priority Order (build order)
1. [x] Reddit
2. [x] Books (PDF + EPUB)
3. [x] YouTube
4. [ ] Instagram Reels
5. [ ] Newsletters / RSS feeds
6. [ ] Podcasts (RSS + audio transcription)
7. [ ] Twitter/X threads
8. [ ] Substack
9. [ ] Hacker News (Show HN, Ask HN)
10. [ ] Wikipedia (featured articles, "Did you know")

## Notes per source
- **Reddit**: Free JSON API, no key needed. Target: r/productivity, r/lifehacks, r/EatCheapAndHealthy, r/personalfinance, r/sleep, r/fitness, r/relationship_advice, r/cookingforbeginners
- **Books**: pypdf2 + ebooklib. Chunk by paragraph. Good for deep-knowledge topics.
- **YouTube**: youtube-transcript-api (free). Curate channel list. Whisper-tiny fallback for no-caption videos.
- **Instagram Reels**: yt-dlp download + Whisper transcription. Low volume, manual curation. Grey-area ToS — handle with care.
- **Newsletters / RSS**: feedparser. Zero cost. Good for curated niche content.
- **Podcasts**: RSS for episodes, yt-dlp or podcastindex.org for audio, Whisper-tiny for transcription.
- **Twitter/X threads**: snscrape or nitter mirrors. Threadreader for long threads.
- **Substack**: Public posts accessible via RSS. Same pipeline as newsletters.
- **Hacker News**: Algolia HN API (free). Filter by points > 100, top comments only.
- **Wikipedia**: Wikipedia API (free). Featured articles + "Did you know" sections.
