CREATE TABLE rooms (
 code TEXT PRIMARY KEY,
 owner TEXT NOT NULL,
 guest TEXT,
 offer TEXT NOT NULL,
 answer TEXT,
 expires INTEGER NOT NULL
);
CREATE INDEX rooms_expiry ON rooms(expires);
CREATE TABLE attempts (
 key TEXT PRIMARY KEY,
 total INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
CREATE INDEX attempts_expiry ON attempts(expires);
