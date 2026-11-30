PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE COLLATE NOCASE,password_hash TEXT NOT NULL,display_name TEXT NOT NULL,avatar_url TEXT,role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','editor','admin')),status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),points INTEGER NOT NULL DEFAULT 0,level INTEGER NOT NULL DEFAULT 1,interests_json TEXT NOT NULL DEFAULT '[]',created_at TEXT NOT NULL DEFAULT(datetime('now')),updated_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY,name TEXT NOT NULL,slug TEXT NOT NULL UNIQUE,description TEXT NOT NULL DEFAULT '',icon TEXT NOT NULL DEFAULT 'layers',sort_order INTEGER NOT NULL DEFAULT 0,is_active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS topics (id TEXT PRIMARY KEY,author_id TEXT REFERENCES users(id) ON DELETE SET NULL,category_id TEXT NOT NULL REFERENCES categories(id),title TEXT NOT NULL,slug TEXT NOT NULL,summary TEXT NOT NULL DEFAULT '',body_md TEXT NOT NULL DEFAULT '',cover_image_url TEXT,tags_json TEXT NOT NULL DEFAULT '[]',difficulty TEXT NOT NULL DEFAULT 'beginner',content_type TEXT NOT NULL DEFAULT 'standard',status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','published','archived','trash')),published_at TEXT,scheduled_at TEXT,view_count INTEGER NOT NULL DEFAULT 0,comment_count INTEGER NOT NULL DEFAULT 0,rating_sum INTEGER NOT NULL DEFAULT 0,rating_count INTEGER NOT NULL DEFAULT 0,seo_title TEXT,seo_description TEXT,created_at TEXT NOT NULL DEFAULT(datetime('now')),updated_at TEXT NOT NULL DEFAULT(datetime('now')),UNIQUE(category_id,slug));
CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY,topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden','deleted')),created_at TEXT NOT NULL DEFAULT(datetime('now')),updated_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS ratings (topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,score INTEGER NOT NULL CHECK(score BETWEEN 1 AND 5),created_at TEXT NOT NULL DEFAULT(datetime('now')),PRIMARY KEY(topic_id,user_id));
CREATE TABLE IF NOT EXISTS likes (topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT(datetime('now')),PRIMARY KEY(topic_id,user_id));
CREATE TABLE IF NOT EXISTS sessions (id_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS ai_jobs (id TEXT PRIMARY KEY,requested_by TEXT REFERENCES users(id) ON DELETE SET NULL,job_type TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','succeeded','failed','cancelled')),input_json TEXT NOT NULL,result_json TEXT,error_message TEXT,model TEXT,attempts INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT(datetime('now')),started_at TEXT,completed_at TEXT);
CREATE TABLE IF NOT EXISTS media_assets (id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,object_key TEXT NOT NULL UNIQUE,public_url TEXT,mime_type TEXT NOT NULL,size_bytes INTEGER NOT NULL DEFAULT 0,alt_text TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE TABLE IF NOT EXISTS activity_events (id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id) ON DELETE SET NULL,event_type TEXT NOT NULL,entity_type TEXT,entity_id TEXT,metadata_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT(datetime('now')));
CREATE INDEX IF NOT EXISTS idx_topics_public ON topics(status,published_at DESC);
CREATE INDEX IF NOT EXISTS idx_topics_category ON topics(category_id,status,published_at DESC);
CREATE INDEX IF NOT EXISTS idx_topics_author ON topics(author_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_topic ON comments(topic_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_status ON ai_jobs(status,created_at);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_events(created_at DESC);
INSERT OR IGNORE INTO categories(id,name,slug,description,icon,sort_order) VALUES
('cat-ai','AI · 기술','technology','인공지능과 기술이 바꾸는 산업과 일상','cpu',1),
('cat-economy','경제 · 트렌드','economy','시장과 비즈니스의 흐름을 읽는 인사이트','trending-up',2),
('cat-issue','시사 · 이슈','current-events','오늘의 주요 이슈와 깊이 있는 해설','globe',3),
('cat-life','여행 · 라이프','travel','새로운 경험과 일상의 영감','compass',4),
('cat-health','건강 · 웰니스','health','건강한 삶을 위한 지식과 습관','heart-pulse',5),
('cat-briefing','AI 브리핑','ai-briefing','복잡한 이슈를 핵심부터 정리하는 브리핑','newspaper',6),
('cat-chart','데이터 차트','chart','숫자와 흐름을 시각적으로 이해하는 데이터','chart-no-axes',7);
