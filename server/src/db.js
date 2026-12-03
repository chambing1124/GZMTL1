import { DatabaseSync } from 'node:sqlite';

/** Execute synchronous work atomically, acquiring the SQLite writer lock first. */
export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDb(filename, since) {
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');
    transaction(db, () => {
      db.exec(
        'CREATE TABLE IF NOT EXISTS schema_version(version INTEGER PRIMARY KEY, appliedAt TEXT NOT NULL)',
      );
      const current = db.prepare('SELECT max(version) AS version FROM schema_version').get().version;
      if (current === 2) return;
      if (current !== null && current !== 1) throw Error('Unsupported database schema version');
      if (current === null) {
        db.exec(`
        CREATE TABLE visitors(visitorId TEXT PRIMARY KEY, tokenHash TEXT NOT NULL UNIQUE,
          nickname TEXT NOT NULL, lang TEXT NOT NULL, createdAt TEXT NOT NULL);
        CREATE TABLE station_serials(stationKey TEXT PRIMARY KEY, lastSerial INTEGER NOT NULL);
        CREATE TABLE checkins(id TEXT PRIMARY KEY, visitorId TEXT NOT NULL REFERENCES visitors,
          stationKey TEXT NOT NULL, spotId TEXT NOT NULL, serial TEXT NOT NULL UNIQUE,
          createdAt TEXT NOT NULL, shareCode TEXT NOT NULL UNIQUE, cardUrl TEXT,
          UNIQUE(visitorId, spotId));
        CREATE INDEX checkins_station ON checkins(stationKey);
        CREATE TABLE product_overrides(productId TEXT PRIMARY KEY, patch TEXT NOT NULL);
        CREATE TABLE clicks(productId TEXT NOT NULL, visitorId TEXT REFERENCES visitors,
          channel TEXT NOT NULL, src TEXT NOT NULL, createdAt TEXT NOT NULL);
        CREATE TABLE events(type TEXT NOT NULL, visitorId TEXT REFERENCES visitors, stationKey TEXT,
          ref TEXT, id TEXT, t INTEGER NOT NULL, createdAt TEXT NOT NULL);
      `);
        db.prepare('INSERT INTO schema_version VALUES(1, ?)').run(since);
      }
      db.exec(`
        CREATE TABLE order_serials(day TEXT PRIMARY KEY, lastSerial INTEGER NOT NULL);
        CREATE TABLE orders(id TEXT PRIMARY KEY, orderNo TEXT NOT NULL UNIQUE, visitorId TEXT REFERENCES visitors,
          shopId TEXT NOT NULL, note TEXT, snapshot TEXT NOT NULL);
        CREATE INDEX orders_shop ON orders(shopId);
      `);
      db.prepare('INSERT INTO schema_version VALUES(2, ?)').run(since);
    });
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}
