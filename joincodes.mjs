// Six-digit join codes. A guest can type one instead of scanning the QR code.
// Each stands in for a session's long secret code, works once, and not for long,
// and worker.mjs limits how fast anyone can try them. Kept in D1.

const LIFE = 30 * 60_000;

let tableReady = false;

export function joinCodes(db) {
  async function ready() {
    if (tableReady) return;
    await db.prepare(`CREATE TABLE IF NOT EXISTS join_codes (
      short TEXT PRIMARY KEY, room TEXT NOT NULL, langs TEXT NOT NULL, mode TEXT NOT NULL, expires INTEGER NOT NULL)`).run();
    tableReady = true;
  }

  return {
    /** A new code for a session, replacing any it had. */
    async issue(room, langs, mode) {
      await ready();
      const now = Date.now();
      await db.prepare('DELETE FROM join_codes WHERE expires < ? OR room = ?').bind(now, room).run();
      for (let tries = 0; tries < 20; tries++) {
        const short = sixDigits();
        const { meta } = await db.prepare('INSERT OR IGNORE INTO join_codes (short, room, langs, mode, expires) VALUES (?, ?, ?, ?, ?)')
          .bind(short, room, langs.join(' '), mode, now + LIFE).run();
        if (meta.changes) return { short, expires: now + LIFE };
      }
      throw new Error('Couldn’t find a free code.');
    },

    /** The session a code leads to, or null. Using it uses it up. */
    async use(short) {
      await ready();
      const row = await db.prepare('DELETE FROM join_codes WHERE short = ? RETURNING room, langs, mode, expires').bind(short).first();
      if (!row || row.expires < Date.now()) return null;
      return { code: row.room, langs: row.langs.split(' '), mode: row.mode };
    },
  };
}

function sixDigits() {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  // 4,294,000,000 is a whole number of millions, so below it every code is equally likely.
  return n < 4_294_000_000 ? String(n % 1_000_000).padStart(6, '0') : sixDigits();
}
