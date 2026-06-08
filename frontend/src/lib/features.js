// Feature flags for NLP-powered enrichment.
// Flip any flag to false to disable that feature globally.
export const FEATURES = {
  // Show extracted key-concept noun chips on FeedCard body text
  NLP_NOUNS: true,

  // Auto-suggest app topics from candidate raw text in the admin ingest view
  NLP_TOPIC_SUGGEST: true,

  // Show a compromise-based actionability score badge on ingest candidates
  NLP_ACTIONABILITY: true,
};
