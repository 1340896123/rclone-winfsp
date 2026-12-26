-- Google 授权令牌加密后写入，expiry 使用毫秒时间戳。
CREATE TABLE IF NOT EXISTS accounts (
  email TEXT PRIMARY KEY,
  refresh TEXT NOT NULL,
  access TEXT NOT NULL,
  expiry INTEGER NOT NULL
);

-- 每个 WebDAV 应用密码独立保存摘要，支持单独撤销。
CREATE TABLE IF NOT EXISTS app_passwords (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  hash TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  created INTEGER NOT NULL
);

-- 浏览器登录会话，只保存会话标识的摘要。
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expiry INTEGER NOT NULL
);

-- 网页和 tus 共用此表。location 是加密的 Google 会话地址。
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  location TEXT NOT NULL,
  size INTEGER NOT NULL,
  created INTEGER NOT NULL,
  finished TEXT
);

CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expiry);

CREATE INDEX IF NOT EXISTS uploads_created ON uploads(created);
