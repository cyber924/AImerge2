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
CREATE INDEX IF NOT EXISTS idx_ads_live ON advertisements(placement,status,sort_order,starts_at,ends_at);

CREATE TABLE IF NOT EXISTS analytics_events (
 id TEXT PRIMARY KEY,
 event_type TEXT NOT NULL,
 topic_id TEXT,
 ad_id TEXT,
 referrer TEXT,
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at,event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_topic ON analytics_events(topic_id,created_at);
CREATE INDEX IF NOT EXISTS idx_analytics_ad ON analytics_events(ad_id,created_at);
