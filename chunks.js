/* PHARMAMITRA chunked data store.
   Instead of ONE big file, the live data is split into small files inside <ROOT>/Data:
     core.json            users, settings, doctors, counters
     stock.json           inventory + purchases
     Months/YYYY-MM.json  sales, returns, write-offs and H1 entries of that month
   Only the chunks that really changed are rewritten (atomic temp-file + rename), so a save touches
   a few KB instead of the whole database, and an old month can never be damaged by today's work. */
const fs = require('fs');
const path = require('path');

const MONTH_KEYS = ['sales', 'rets', 'wo', 'h1'];
const CORE_SKIP = ['inv', 'purch'].concat(MONTH_KEYS);

const dataDir = (root) => path.join(root, 'Data');
const monthsDir = (root) => path.join(root, 'Data', 'Months');
const prevDir = (root) => path.join(root, 'Data', 'Prev');

function ym(x) {
  const t = String((x && (x.date || x.d || x.dt || x.t)) || '');
  let m = t.match(/(\d{4})-(\d{2})-\d{2}/);
  if (m) return m[1] + '-' + m[2];
  m = t.match(/(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  if (m) return m[3] + '-' + (m[2].length < 2 ? '0' : '') + m[2];
  return 'undated';
}

/* split one database object into { relativeFile: textContent } */
function split(db) {
  const out = {};
  const core = {};
  Object.keys(db).forEach((k) => { if (!CORE_SKIP.includes(k)) core[k] = db[k]; });
  out['core.json'] = JSON.stringify(core);
  out['stock.json'] = JSON.stringify({ inv: db.inv || [], purch: db.purch || [] });
  const months = {};
  MONTH_KEYS.forEach((key) => {
    (db[key] || []).forEach((x) => {
      const m = ym(x);
      (months[m] = months[m] || { sales: [], rets: [], wo: [], h1: [] })[key].push(x);
    });
  });
  Object.keys(months).forEach((m) => { out['Months/' + m + '.json'] = JSON.stringify(months[m]); });
  return out;
}

/* join the chunks back into one database object (newest month first, order inside a month kept) */
function join(parts) {
  const db = JSON.parse(parts['core.json']);
  const st = JSON.parse(parts['stock.json']);
  db.inv = st.inv || []; db.purch = st.purch || [];
  MONTH_KEYS.forEach((k) => { db[k] = []; });
  Object.keys(parts).filter((f) => f.startsWith('Months/')).sort().reverse().forEach((f) => {
    const m = JSON.parse(parts[f]);
    MONTH_KEYS.forEach((k) => { if (Array.isArray(m[k])) db[k].push(...m[k]); });
  });
  return db;
}

function atomicWrite(file, data) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  return tmp;
}

/* write only changed chunks. Phase 1: write every changed chunk to a temp file. Phase 2: rename them all. */
function save(root, db, opts) {
  opts = opts || {};
  const parts = split(db);
  fs.mkdirSync(monthsDir(root), { recursive: true });
  const todo = [];
  for (const rel of Object.keys(parts)) {
    const file = path.join(dataDir(root), rel);
    let same = false;
    try { same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === parts[rel]; } catch (e) { same = false; }
    if (!same) todo.push([rel, file]);
  }
  const tmps = [];
  try {
    for (const [rel, file] of todo) tmps.push([atomicWrite(file, parts[rel]), file, rel]);
  } catch (e) {
    tmps.forEach(([t]) => { try { fs.unlinkSync(t); } catch (x) {} });
    throw e;
  }
  // keep a rolling "previous version" of each chunk we are about to replace (at most one copy per minute)
  fs.mkdirSync(path.join(prevDir(root), 'Months'), { recursive: true });
  for (const [, file, rel] of tmps) {
    try {
      if (fs.existsSync(file)) {
        const pv = path.join(prevDir(root), rel);
        let old = 1e12;
        try { old = Date.now() - fs.statSync(pv).mtimeMs; } catch (x) {}
        if (old > (opts.prevEveryMs === undefined ? 60000 : opts.prevEveryMs)) fs.copyFileSync(file, pv);
      }
    } catch (x) { /* previous copy is a bonus */ }
  }
  for (const [t, file] of tmps) fs.renameSync(t, file);
  // an old month file that no longer has any data (after a fresh start) is removed
  try {
    for (const f of fs.readdirSync(monthsDir(root))) {
      if (/\.json$/.test(f) && !parts['Months/' + f]) fs.unlinkSync(path.join(monthsDir(root), f));
    }
  } catch (x) {}
  return { written: tmps.length, total: Object.keys(parts).length };
}

const okCore = (t) => { try { const o = JSON.parse(t); return !!(o && o.users); } catch (e) { return false; } };
const okAny = (t) => { try { JSON.parse(t); return true; } catch (e) { return false; } };

function readOne(root, rel, check) {
  for (const base of [dataDir(root), prevDir(root)]) {
    try {
      const f = path.join(base, rel);
      if (fs.existsSync(f)) { const t = fs.readFileSync(f, 'utf8'); if (check(t)) return t; }
    } catch (e) { /* next */ }
  }
  return null;
}

/* returns the database object, or null when there is no (valid) chunked data */
function load(root) {
  const core = readOne(root, 'core.json', okCore);
  if (!core) return null;
  const stock = readOne(root, 'stock.json', okAny);
  if (!stock) return null;
  const parts = { 'core.json': core, 'stock.json': stock };
  let files = [];
  try { files = fs.readdirSync(monthsDir(root)).filter((f) => /^\d{4}-\d{2}\.json$|^undated\.json$/.test(f)); } catch (e) {}
  for (const f of files) {
    const t = readOne(root, 'Months/' + f, okAny);
    if (t === null) return null; // a month file is damaged and has no good previous copy -> let the caller use a backup
    parts['Months/' + f] = t;
  }
  return join(parts);
}

/* load from any "Data" folder (used to restore from a pen-drive copy) */
function loadFromDataDir(dir) {
  const root = path.dirname(dir);
  if (path.basename(dir).toLowerCase() === 'data') {
    const db = load(root);
    if (db) return db;
    const legacy = path.join(dir, 'pharmamitra_data.json');
    try { if (fs.existsSync(legacy)) { const o = JSON.parse(fs.readFileSync(legacy, 'utf8')); return o.data || o; } } catch (e) {}
  }
  return null;
}

module.exports = { split, join, save, load, loadFromDataDir, ym };
