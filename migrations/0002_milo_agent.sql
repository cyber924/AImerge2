CREATE TABLE IF NOT EXISTS agent_conversations (
 id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL DEFAULT '새 대화', mode TEXT NOT NULL DEFAULT 'public',
 created_at TEXT NOT NULL DEFAULT(datetime('now')), updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE TABLE IF NOT EXISTS agent_messages (
 id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES agent_conversations(id) ON DELETE CASCADE,
 user_id TEXT REFERENCES users(id) ON DELETE SET NULL, role TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
 content TEXT NOT NULL, metadata_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE TABLE IF NOT EXISTS agent_memories (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 memory_type TEXT NOT NULL CHECK(memory_type IN ('preference','context','instruction')),
 memory_text TEXT NOT NULL, source_conversation_id TEXT REFERENCES agent_conversations(id) ON DELETE SET NULL,
 is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT(datetime('now')), updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE TABLE IF NOT EXISTS agent_runs (
 id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 conversation_id TEXT REFERENCES agent_conversations(id) ON DELETE SET NULL,
 task_type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'completed',
 input_summary TEXT NOT NULL, result_summary TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE TABLE IF NOT EXISTS agent_tool_events (
 id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
 tool_name TEXT NOT NULL, input_json TEXT NOT NULL DEFAULT '{}', result_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_agent_conversations_user ON agent_conversations(user_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_messages_conversation ON agent_messages(conversation_id,created_at);
CREATE INDEX IF NOT EXISTS idx_agent_memories_user ON agent_memories(user_id,is_active,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_runs_user ON agent_runs(user_id,created_at DESC);
