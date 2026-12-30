CREATE TABLE attempts (key TEXT PRIMARY KEY,total INTEGER NOT NULL,expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE meetings (
 code TEXT PRIMARY KEY,
 host TEXT NOT NULL,
 started INTEGER NOT NULL DEFAULT 0,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX meeting_expiry ON meetings(expires);
--> statement-breakpoint
CREATE TABLE attendees (
 seat INTEGER PRIMARY KEY AUTOINCREMENT,
 room TEXT NOT NULL REFERENCES meetings(code) ON DELETE CASCADE,
 uid TEXT NOT NULL UNIQUE,
 token TEXT NOT NULL UNIQUE,
 pub TEXT NOT NULL,
 lang TEXT NOT NULL,
 seen INTEGER NOT NULL,
 ready INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX group_members ON attendees(room,seen);
--> statement-breakpoint
CREATE TABLE deliveries (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 room TEXT NOT NULL REFERENCES meetings(code) ON DELETE CASCADE,
 src TEXT NOT NULL, dest TEXT NOT NULL,
 packet TEXT NOT NULL, expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX incoming ON deliveries(room,dest,id);
--> statement-breakpoint
CREATE INDEX delivery_expiry ON deliveries(expires);
