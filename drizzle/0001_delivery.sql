CREATE TABLE signals (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 room TEXT NOT NULL,
 destination TEXT NOT NULL,
 ciphertext TEXT NOT NULL,
 expires INTEGER NOT NULL
);
CREATE INDEX signals_dest ON signals(room,destination,id);
CREATE INDEX signals_expiry ON signals(expires);
