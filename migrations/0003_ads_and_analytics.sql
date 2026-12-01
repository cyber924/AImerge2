PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS advertisements (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 image_url TEXT NOT NULL DEFAULT '',
 target_url TEXT NOT NULL,
 placement TEXT NOT NULL DEFAULT 'article_sidebar',
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused')),
 starts_at TEXT,
 ends_at TEXT,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ads_slot_status ON advertisements(placement,status,starts_at,ends_at);
CREATE TABLE IF NOT EXISTS ad_events (
 id TEXT PRIMARY KEY,
 ad_id TEXT NOT NULL REFERENCES advertisements(id) ON DELETE CASCADE,
 event_type TEXT NOT NULL CHECK(event_type IN ('impression','click')),
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ad_events_ad_date ON ad_events(ad_id,event_type,created_at DESC);
CREATE TABLE IF NOT EXISTS topic_views (
 id TEXT PRIMARY KEY,
 topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
 viewed_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_topic_views_date ON topic_views(viewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_topic_views_topic_date ON topic_views(topic_id,viewed_at DESC);
