// Saved sessions when running on your own PC: one JSON file each, in ./sessions

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export function fileStore(folder) {
  const file = (id) => path.join(folder, `${id}.json`);
  const read = async (id) => {
    try { return JSON.parse(await readFile(file(id), 'utf8')); } catch { return null; }
  };
  let last = Promise.resolve(); // one write at a time
  const inTurn = (work) => { last = last.then(work, work); return last; };

  return {
    async list() {
      const names = await readdir(folder).catch(() => []);
      const sessions = await Promise.all(names.filter((n) => n.endsWith('.json')).map((n) => read(n.slice(0, -5))));
      return sessions.filter((s) => s?.lines.length)
        .map(({ id, started, kind, lines }) => ({ id, started, kind, count: lines.length, ended: lines.at(-1).at, first: lines[0].text, langs: lines[0].pair }))
        .sort((a, b) => b.started - a.started);
    },
    get: read,
    add: (session) => inTurn(async () => {
      await mkdir(folder, { recursive: true });
      const saved = (await read(session.id)) ?? { ...session, lines: [] };
      const lines = new Map([...saved.lines, ...session.lines].map((l) => [l.id, l]));
      saved.started = Math.min(saved.started, session.started);
      saved.lines = [...lines.values()].sort((a, b) => a.n - b.n || a.at - b.at);
      await writeFile(file(session.id), JSON.stringify(saved, null, 1));
    }),
    remove: (id) => inTurn(() => rm(file(id), { force: true })),
  };
}
