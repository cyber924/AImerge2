PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS advertisements (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 image_url TEXT,
 target_url TEXT,
 placement TEXT NOT NULL DEFAULT 'article_sidebar',
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused','archived')),
 starts_at TEXT,
 ends_at TEXT,
 sort_order INTEGER NOT NULL DEFAULT 0,
 impressions INTEGER NOT NULL DEFAULT 0,
 clicks INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT(datetime('now')),
 updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ads_slot_status ON advertisements(placement,status,sort_order,created_at);
CREATE TABLE IF NOT EXISTS analytics_events (
 id TEXT PRIMARY KEY,
 event_type TEXT NOT NULL,
 topic_id TEXT REFERENCES topics(id) ON DELETE CASCADE,
 ad_id TEXT REFERENCES advertisements(id) ON DELETE CASCADE,
 referrer TEXT,
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_analytics_events_type_date ON analytics_events(event_type,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_topic_date ON analytics_events(topic_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_ad_date ON analytics_events(ad_id,created_at DESC);
