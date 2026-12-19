const { app, BrowserWindow, ipcMain, dialog, shell, clipboard } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const chunks = require('./chunks');
const xlsx = require('./xlsx');

/* ---------- folders ---------- */
const SUBS = ['Data', 'Bills', 'Backups',
  'Records/Daily', 'Records/Weekly', 'Records/Monthly',
  'Backups/Daily', 'Backups/Weekly', 'Backups/Monthly',
  'PDF/Daily', 'PDF/Weekly', 'PDF/Monthly', 'Orders', 'Excel', 'Logs'];
const CLEARABLE = ['Records', 'PDF', 'Bills'];
let ROOT = null;

function pickRoot() {
  const tries = [];
  /* portable build running from a pen drive: keep all data next to the .exe */
  if (process.env.PORTABLE_EXECUTABLE_DIR) tries.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'PHARMAMITRA_Data'));
  if (process.env.PHARMAMITRA_ROOT) tries.push(process.env.PHARMAMITRA_ROOT);
  if (process.platform === 'win32') tries.push('C:\\PHARMAMITRA');
  tries.push(path.join(app.getPath('documents'), 'PHARMAMITRA'));
  for (const t of tries) {
    try {
      fs.mkdirSync(t, { recursive: true });
      for (const s of SUBS) fs.mkdirSync(path.join(t, s), { recursive: true });
      fs.accessSync(t, fs.constants.W_OK);
      return t;
    } catch (e) { /* try next */ }
  }
  throw new Error('Cannot create the PHARMAMITRA data folder');
}

const cfgFile = () => path.join(ROOT, 'config.json');
function readCfg() { try { return JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch (e) { return {}; } }
function writeCfg(o) { try { fs.writeFileSync(cfgFile(), JSON.stringify(o, null, 2)); } catch (e) {} }

/* small text log (Logs\\app_log.txt) so a problem can be seen afterwards; trimmed when it gets big */
function logLine(where, msg) {
  try {
    const f = path.join(ROOT, 'Logs', 'app_log.txt');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    try { if (fs.statSync(f).size > 400000) fs.renameSync(f, path.join(ROOT, 'Logs', 'app_log_old.txt')); } catch (x) {}
    fs.appendFileSync(f, new Date().toLocaleString() + '  [' + where + ']  ' + String(msg).replace(/\s+$/, '') + '\r\n');
  } catch (x) { /* a log must never break the program */ }
}

function atomicWrite(file, data) {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file); // swap in only after the temp file is fully written
}

const dataFile = () => path.join(ROOT, 'Data', 'pharmamitra_data.json');
const prevFile = () => path.join(ROOT, 'Data', 'pharmamitra_data.prev.json');
const okJson = (t) => { try { const o = JSON.parse(t); return !!(o && (o.data || o).users); } catch (e) { return false; } };

function newestBackup() {
  let best = null;
  for (const sub of ['Backups/Daily', 'Backups']) {
    try {
      const dir = path.join(ROOT, sub);
      const f = fs.readdirSync(dir).filter((x) => /^PHARMAMITRA_Backup_.*\.json$/.test(x)).sort().pop();
      if (f && (!best || f.slice(0, 29) > best.name.slice(0, 29))) best = { name: f, file: path.join(dir, f) };
    } catch (e) { /* next */ }
  }
  return best ? best.file : null;
}

/* one-time tidy-up of the old backup layout: dated files go into Backups/Daily, timed extras into Backups/Old */
function migrateBackups() {
  try {
    const dir = path.join(ROOT, 'Backups');
    for (const x of fs.readdirSync(dir)) {
      if (!/^PHARMAMITRA_Backup_.*\.json$/.test(x)) continue;
      const from = path.join(dir, x);
      if (/^PHARMAMITRA_Backup_\d{4}-\d{2}-\d{2}\.json$/.test(x)) {
        const to = path.join(dir, 'Daily', x);
        if (!fs.existsSync(to)) fs.renameSync(from, to); else fs.unlinkSync(from);
      } else {
        fs.mkdirSync(path.join(dir, 'Old'), { recursive: true });
        fs.renameSync(from, path.join(dir, 'Old', x));
      }
    }
  } catch (e) { /* not important */ }
}

/* ---------- data ---------- */
ipcMain.on('pm:info', (e) => { e.returnValue = { root: ROOT }; });

const wrap = (db) => JSON.stringify({ app: 'pharmacy', v: 12, at: new Date().toISOString(), data: db });

ipcMain.on('pm:load', (e) => {
  let out = null;
  try {
    // 1) the chunked store (Data\core.json, stock.json, Months\*.json)
    const db = chunks.load(ROOT);
    if (db) out = wrap(db);
    // 2) the old single-file layout (version 2.4 and before)
    if (!out && fs.existsSync(dataFile())) {
      const t = fs.readFileSync(dataFile(), 'utf8');
      if (okJson(t)) out = t;
      else { // keep the damaged file for inspection, never overwrite it silently
        try { fs.copyFileSync(dataFile(), path.join(ROOT, 'Data', 'DAMAGED_' + Date.now() + '.json')); } catch (x) {}
      }
    }
    if (!out && fs.existsSync(prevFile())) { const t = fs.readFileSync(prevFile(), 'utf8'); if (okJson(t)) out = t; }
    // 3) the newest backup
    if (!out) { const b = newestBackup(); if (b) { const t = fs.readFileSync(b, 'utf8'); if (okJson(t)) out = t; } }
  } catch (x) {}
  e.returnValue = out;
});

ipcMain.on('pm:save', (e, text) => {
  try {
    const o = JSON.parse(text), db = o.data || o;
    chunks.save(ROOT, db);
    // the old single file is retired once the chunked files are safely written (kept, renamed, as a safety copy)
    for (const [from, to] of [[dataFile(), 'pharmamitra_data.old_v24.json'], [prevFile(), 'pharmamitra_data.old_v24_prev.json']]) {
      try { if (fs.existsSync(from)) fs.renameSync(from, path.join(ROOT, 'Data', to)); } catch (x) {}
    }
    e.returnValue = true;
  } catch (x) { e.returnValue = false; }
});

const safeName = (n) => path.basename(String(n)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');

ipcMain.handle('pm:put', async (_e, sub, name, data) => {
  try {
    if (!SUBS.includes(sub)) return null;
    const f = path.join(ROOT, sub, safeName(name));
    atomicWrite(f, typeof data === 'string' ? data : Buffer.from(data));
    return f;
  } catch (x) { return null; }
});

/* many small files at once (daily / weekly / monthly record files) - skips files that did not change */
ipcMain.handle('pm:putmany', async (_e, list) => {
  let written = 0;
  try {
    for (const it of list || []) {
      const [sub, name, text] = it;
      if (!SUBS.includes(sub)) continue;
      const f = path.join(ROOT, sub, safeName(name));
      try { if (fs.existsSync(f) && fs.readFileSync(f, 'utf8') === text) continue; } catch (x) {}
      atomicWrite(f, text);
      written++;
    }
  } catch (x) { return { ok: false, written }; }
  return { ok: true, written };
});

/* real (vector, sharp) PDF made by Chromium itself - text stays crisp at any zoom. One automatic retry; any failure is written to Logs\\app_log.txt */
async function makePdf(sub, name, html) {
  let w = null;
  const tmp = path.join(app.getPath('temp'), 'pm_pdf_' + Date.now() + '_' + Math.floor(Math.random() * 1e6) + '.html');
  try {
    fs.writeFileSync(tmp, String(html), 'utf8');
    w = new BrowserWindow({ show: false, width: 900, height: 1200,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
    await w.loadFile(tmp);
    const buf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
    if (!buf || buf.length < 500) throw new Error('empty PDF');
    const f = path.join(ROOT, sub, safeName(name));
    atomicWrite(f, Buffer.from(buf));
    return f;
  } finally {
    try { if (w) w.destroy(); } catch (y) {}
    try { fs.unlinkSync(tmp); } catch (y) {}
  }
}
ipcMain.handle('pm:pdf', async (_e, sub, name, html) => {
  if (!SUBS.includes(sub)) return null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try { return await makePdf(sub, name, html); }
    catch (x) { logLine('pdf', sub + '/' + name + ' attempt ' + attempt + ': ' + ((x && x.stack) || x)); await new Promise((r) => setTimeout(r, 600)); }
  }
  return null;
});

/* Excel workbook (sheets built by the page) */
ipcMain.handle('pm:excel', async (_e, name, sheets) => {
  try {
    const f = path.join(ROOT, 'Excel', safeName(name));
    atomicWrite(f, xlsx.build(sheets));
    return f;
  } catch (x) { logLine('excel', (x && x.stack) || x); return null; }
});

/* names of the files in one folder (used to find missing PDFs) */
ipcMain.handle('pm:list', async (_e, sub) => {
  try { if (!SUBS.includes(sub)) return []; return fs.readdirSync(path.join(ROOT, sub)).filter((x) => !/\.tmp$/i.test(x)); } catch (x) { return []; }
});

/* fresh start: empties Records, PDF and/or Bills (the app makes a backup first) */
ipcMain.handle('pm:clear', async (_e, tops) => {
  let n = 0;
  const rm = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) rm(p); else { try { fs.unlinkSync(p); n++; } catch (x) {} }
    }
  };
  try {
    for (const t of tops || []) if (CLEARABLE.includes(t)) { const d = path.join(ROOT, t); if (fs.existsSync(d)) rm(d); }
    return { ok: true, n };
  } catch (x) { return { ok: false, n }; }
});

/* ONE file per day, ONE per week (Week 1-4 of a month), ONE per month. Saving again the same day/week/month overwrites it. */
function backupNames(d) {
  const p = (n) => (n < 10 ? '0' : '') + n, y = d.getFullYear(), m = p(d.getMonth() + 1), day = d.getDate();
  const w = day <= 7 ? 1 : day <= 14 ? 2 : day <= 21 ? 3 : 4;
  const last = new Date(y, d.getMonth() + 1, 0).getDate();
  const a = (w - 1) * 7 + 1, b = w === 4 ? last : w * 7;
  return {
    daily: 'PHARMAMITRA_Backup_' + y + '-' + m + '-' + p(day) + '.json',
    weekly: 'PHARMAMITRA_Backup_' + y + '-' + m + '_Week' + w + '_days_' + p(a) + '-' + p(b) + '.json',
    monthly: 'PHARMAMITRA_Backup_' + y + '-' + m + '.json'
  };
}

ipcMain.handle('pm:backup', async (_e, text) => {
  try {
    if (!okJson(text)) { logLine('backup', 'refused: the data given was not valid'); return { ok: false }; } // never replace good backups with bad data
    const n = backupNames(new Date());
    const set = [['Daily', n.daily], ['Weekly', n.weekly], ['Monthly', n.monthly]];
    for (const [sub, name] of set) atomicWrite(path.join(ROOT, 'Backups', sub, name), text);
    // keep the newest 120 daily files (weekly and monthly files are kept for ever - they are small in number)
    try {
      const dir = path.join(ROOT, 'Backups', 'Daily');
      const all = fs.readdirSync(dir).filter((x) => /^PHARMAMITRA_Backup_.*\.json$/.test(x)).sort();
      all.slice(0, Math.max(0, all.length - 120)).forEach((x) => { try { fs.unlinkSync(path.join(dir, x)); } catch (y) {} });
    } catch (x) {}
    return { ok: true, files: n };
  } catch (x) { logLine('backup', (x && x.stack) || x); return { ok: false }; }
});

/* ---------- Restore helpers: list the backups on this computer, read one, or browse for a file ---------- */
ipcMain.handle('pm:listbackups', async () => {
  const out = [];
  const scan = (sub, kind, rx, limit) => {
    try {
      const dir = path.join(ROOT, sub);
      fs.readdirSync(dir).filter((x) => rx.test(x)).map((x) => ({ x, t: fs.statSync(path.join(dir, x)) }))
        .sort((a, b) => b.t.mtimeMs - a.t.mtimeMs).slice(0, limit)
        .forEach(({ x, t }) => out.push({ kind, sub, name: x, mtime: t.mtimeMs, size: t.size }));
    } catch (e) { /* folder missing */ }
  };
  scan('Backups/Daily', 'Daily', /^PHARMAMITRA_Backup_.*\.json$/, 45);
  scan('Backups/Weekly', 'Weekly', /^PHARMAMITRA_Backup_.*\.json$/, 20);
  scan('Backups/Monthly', 'Monthly', /^PHARMAMITRA_Backup_.*\.json$/, 24);
  scan('Backups', 'Safety', /^PHARMAMITRA_(BeforeRestore|BeforeWipe|BeforeConflictOverwrite|RejectedIncoming)_.*\.json$/, 10);
  return out;
});

ipcMain.handle('pm:readbackup', async (_e, sub, name) => {
  try {
    if (!['Backups/Daily', 'Backups/Weekly', 'Backups/Monthly', 'Backups'].includes(sub)) return { ok: false };
    const f = path.join(ROOT, sub, safeName(name));
    const t = fs.readFileSync(f, 'utf8');
    return okJson(t) ? { ok: true, text: t } : { ok: false, error: 'That backup file is damaged. Choose another date.' };
  } catch (x) { return { ok: false, error: 'The file could not be read.' }; }
});


/* ---------- reading a PHARMAMITRA_Full_*.zip made on the phone (or a zipped PHARMAMITRA_Copy folder) ---------- */
function unzipAll(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = {};
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const meth = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl).replace(/\\/g, '/');
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), raw = buf.subarray(ds, ds + cs);
    if (!name.endsWith('/')) out[name] = meth === 0 ? raw : zlib.inflateRawSync(raw);
    p += 46 + nl + el + cl;
  }
  return out;
}
function dbFromZip(file) {
  const z = unzipAll(fs.readFileSync(file)), ks = Object.keys(z);
  const core = ks.find((k) => /(^|\/)Data\/core\.json$/.test(k));
  if (core) {
    const pre = core.slice(0, -9), parts = {};
    ks.forEach((k) => { if (k.startsWith(pre)) { const r = k.slice(pre.length); if (r === 'core.json' || r === 'stock.json' || /^Months\/[^\/]+\.json$/.test(r)) parts[r] = z[k].toString('utf8'); } });
    if (parts['core.json'] && parts['stock.json']) return chunks.join(parts);
  }
  const fk = ks.filter((k) => /PHARMAMITRA_(Full|Backup)_[^\/]*\.json$/.test(k)).sort().pop();
  if (fk) { const o = JSON.parse(z[fk].toString('utf8')); return o.data || o; }
  return null;
}
/* newest usable database inside a folder: Data\ chunks, PHARMAMITRA_Full_*.json/.zip, PHARMAMITRA_Backup_*.json/.zip, Backups\Daily */
function newestDb(c) {
  const cand = [];
  try { const db = chunks.loadFromDataDir(path.join(c, 'Data')); if (db && db.users) cand.push(db); } catch (x) {}
  const scan = (dir, rx) => { try { return fs.readdirSync(dir).filter((x) => rx.test(x)).map((x) => path.join(dir, x)); } catch (e) { return []; } };
  const files = scan(c, /^PHARMAMITRA_(Full|Backup)_.*\.(json|zip)$/i).concat(scan(path.join(c, 'Backups', 'Daily'), /^PHARMAMITRA_Backup_.*\.json$/i));
  files.sort().reverse().slice(0, 6).forEach((f) => {
    try {
      let d = null;
      if (/\.zip$/i.test(f)) d = dbFromZip(f); else { const t = fs.readFileSync(f, 'utf8'); if (okJson(t)) { const o = JSON.parse(t); d = o.data || o; } }
      if (d && d.users) cand.push(d);
    } catch (x) {}
  });
  cand.sort((a, b) => ((b.meta && b.meta.rev) || 0) - ((a.meta && a.meta.rev) || 0));
  return cand[0] || null;
}

ipcMain.handle('pm:pickbackupfile', async () => {
  try {
    const cfg = readCfg();
    const start = fs.existsSync(path.join(ROOT, 'Backups', 'Daily')) ? path.join(ROOT, 'Backups', 'Daily') : ROOT;
    const r = await dialog.showOpenDialog(win, { title: 'Choose a backup file (PHARMAMITRA_Backup_… or PHARMAMITRA_Full_…)', defaultPath: cfg.penDir || start,
      properties: ['openFile'], filters: [{ name: 'PHARMAMITRA backup (.json or .zip)', extensions: ['json', 'zip'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true };
    if (/\.zip$/i.test(r.filePaths[0])) {
      const db = dbFromZip(r.filePaths[0]);
      if (db && db.users) return { ok: true, text: wrap(db), name: path.basename(r.filePaths[0]) };
      return { ok: false, error: 'No PHARMAMITRA data was found inside that zip file.' };
    }
    const t = fs.readFileSync(r.filePaths[0], 'utf8');
    if (!okJson(t)) return { ok: false, error: 'This is not a PHARMAMITRA backup file.\n\nChoose a file named  PHARMAMITRA_Backup_<date>.json  or  PHARMAMITRA_Full_<date>.json.' };
    return { ok: true, text: t, name: path.basename(r.filePaths[0]) };
  } catch (x) { return { ok: false, error: 'The file could not be read.' }; }
});

let win = null;

ipcMain.handle('pm:open', async (_e, sub) => {
  const ok = ['Records', 'PDF', 'Bills', 'Backups', 'Data', 'Orders', 'Excel', 'Logs'];
  await shell.openPath(sub && ok.includes(sub) ? path.join(ROOT, sub) : ROOT);
  return true;
});
ipcMain.handle('pm:refocus', async () => { if (win) { win.blur(); win.focus(); win.webContents.focus(); } return true; });
ipcMain.handle('pm:print', () => new Promise((ok) => {
  if (!win) return ok(false);
  win.webContents.print({ silent: false, printBackground: true }, (success) => ok(success));
}));
/* ---------- Storage: copy EVERYTHING to a pen drive / another folder, and restore from it ---------- */
async function copyTree(src, dst, st, skipTop) {
  await fs.promises.mkdir(dst, { recursive: true });
  for (const e of await fs.promises.readdir(src, { withFileTypes: true })) {
    if (/\.tmp$/i.test(e.name)) continue;
    if (skipTop && e.name === skipTop) continue;
    const s1 = path.join(src, e.name), d1 = path.join(dst, e.name);
    if (e.isDirectory()) { await copyTree(s1, d1, st, null); continue; }
    try {
      const a = await fs.promises.stat(s1);
      let same = false;
      try { const b = await fs.promises.stat(d1); same = b.size === a.size && Math.abs(b.mtimeMs - a.mtimeMs) < 2500; } catch (x) {}
      if (same) { st.skipped++; continue; }
      await fs.promises.copyFile(s1, d1);
      try { await fs.promises.utimes(d1, a.atime, a.mtime); } catch (x) {}
      st.copied++;
    } catch (x) { st.failed++; if (!st.err) st.err = String((x && x.message) || x); }
  }
}
const inside = (child, parent) => { const r = path.relative(path.resolve(parent), path.resolve(child)); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

ipcMain.handle('pm:copyall', async (_e, snapText) => {
  try {
    const cfg = readCfg();
    const r = await dialog.showOpenDialog(win, { title: 'Choose the pen drive (or any folder) for the full copy', defaultPath: cfg.penDir || undefined, properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true };
    const dest = path.join(r.filePaths[0], 'PHARMAMITRA_Copy');
    if (inside(dest, ROOT) || inside(ROOT, dest)) return { ok: false, error: 'Choose a place outside the PHARMAMITRA folder (for example your pen drive).' };
    cfg.penDir = r.filePaths[0]; writeCfg(cfg);
    const st = { copied: 0, skipped: 0, failed: 0, err: '' };
    await copyTree(ROOT, dest, st, null);
    const d = new Date(), p = (n) => (n < 10 ? '0' : '') + n;
    const fullName = 'PHARMAMITRA_Full_' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.json';
    try { atomicWrite(path.join(dest, fullName), snapText || ''); } catch (x) { st.failed++; st.err = st.err || String(x.message || x); }
    try { fs.writeFileSync(path.join(dest, 'HOW_TO_RESTORE.txt'), 'PHARMAMITRA full copy\r\n\r\nOn the computer: open PHARMAMITRA > Storage > "Restore from pen drive", choose THIS pen drive/folder (the one that contains the folder PHARMAMITRA_Copy).\r\nOr restore the single file ' + fullName + ' with "Restore from a backup file".\r\n'); } catch (x) {}
    return { ok: true, dest, copied: st.copied, skipped: st.skipped, failed: st.failed, err: st.err, full: fullName };
  } catch (x) { return { ok: false, error: String((x && x.message) || x) }; }
});

ipcMain.handle('pm:pickrestore', async () => {
  try {
    const cfg = readCfg();
    const r = await dialog.showOpenDialog(win, { title: 'Choose the pen drive (or the PHARMAMITRA_Copy folder) to restore from', defaultPath: cfg.penDir || undefined, properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true };
    const base = r.filePaths[0];
    const cands = [base, path.join(base, 'PHARMAMITRA_Copy'), path.join(base, 'PHARMAMITRA')];
    try { fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).slice(0, 40).forEach((e) => cands.push(path.join(base, e.name), path.join(base, e.name, 'PHARMAMITRA_Copy'))); } catch (x) {}
    let best = null;
    for (const c of cands) {
      let db = null;
      try { db = newestDb(c); } catch (x) {}
      if (db && db.users) { const rv = (db.meta && db.meta.rev) || 0; if (!best || rv > best.rv) best = { c, db, rv }; }
    }
    if (best) {
      const real = fs.existsSync(path.join(best.c, 'Data')) || fs.existsSync(path.join(best.c, 'Bills'));
      return { ok: true, from: real ? best.c : null, text: wrap(best.db) };
    }
    return { ok: false, error: 'No PHARMAMITRA data was found in that folder.' };
  } catch (x) { return { ok: false, error: String((x && x.message) || x) }; }
});

/* after the data is restored: bring back the bill PDFs, summaries, records and backups from the same copy */
ipcMain.handle('pm:restorefiles', async (_e, from) => {
  try {
    if (!from || !fs.existsSync(from) || inside(from, ROOT) || inside(ROOT, from)) return { ok: false };
    const st = { copied: 0, skipped: 0, failed: 0, err: '' };
    await copyTree(from, ROOT, st, 'Data');
    return { ok: true, copied: st.copied, skipped: st.skipped, failed: st.failed };
  } catch (x) { return { ok: false }; }
});

/* ---------- WhatsApp: open the customer's chat and attach the bill PDF ----------
   1. the PDF is put on the clipboard (as a file, same as Explorer > Copy)
   2. WhatsApp is opened on that number (whatsapp://send)
   3. a small PowerShell helper finds the WhatsApp window, brings it to the front with real Windows calls,
      puts the PDF on the clipboard again and presses Ctrl+V (and Enter, if "send automatically" is on)
   Every step is written to Logs\whatsapp_log.txt, so if it ever fails we can see exactly where it stopped. */
function waScript(file, wait, send) {
  return `
$ErrorActionPreference = 'Stop'
try {
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class PMWin {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static IntPtr Find() {
    IntPtr best = IntPtr.Zero; int bestScore = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      StringBuilder sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      StringBuilder cn = new StringBuilder(256); GetClassName(h, cn, 256);
      if (cn.ToString() == "CabinetWClass") return true;
      string t = sb.ToString().Trim();
      int score = 0;
      if (t.Equals("WhatsApp", StringComparison.OrdinalIgnoreCase)) score = 3;
      else if (t.StartsWith("WhatsApp", StringComparison.OrdinalIgnoreCase)) score = 1;
      if (score > bestScore) { bestScore = score; best = h; }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static bool Activate(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    IntPtr fg = GetForegroundWindow();
    uint fgT = GetWindowThreadProcessId(fg, IntPtr.Zero), me = GetCurrentThreadId();
    bool att = false;
    if (fgT != 0 && fgT != me) att = AttachThreadInput(me, fgT, true);
    BringWindowToTop(h); SetForegroundWindow(h);
    if (att) AttachThreadInput(me, fgT, false);
    return GetForegroundWindow() == h;
  }
  public static void Press(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(40); keybd_event(vk, 0, 2, UIntPtr.Zero); }
  public static void Combo(byte mod, byte vk) { keybd_event(mod, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(40); Press(vk); System.Threading.Thread.Sleep(40); keybd_event(mod, 0, 2, UIntPtr.Zero); }
}
'@
$file = '${file.replace(/'/g, "''")}'
$h = [IntPtr]::Zero
$end = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt $end) { $h = [PMWin]::Find(); if ($h -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 400 }
if ($h -eq [IntPtr]::Zero) { Write-Output 'no-window'; exit 2 }
Write-Output 'window-found'
Start-Sleep -Milliseconds ${wait}
$ok = $false
for ($i = 0; $i -lt 6; $i++) {
  $h = [PMWin]::Find()
  if ($h -ne [IntPtr]::Zero -and [PMWin]::Activate($h)) { $ok = $true; break }
  Start-Sleep -Milliseconds 500
}
if (-not $ok) { Write-Output 'no-focus'; exit 3 }
Write-Output 'focused'
$sc = New-Object System.Collections.Specialized.StringCollection
[void]$sc.Add($file)
$set = $false
for ($i = 0; $i -lt 8; $i++) { try { [System.Windows.Forms.Clipboard]::SetFileDropList($sc); $set = $true; break } catch { Start-Sleep -Milliseconds 250 } }
if (-not $set) { Write-Output 'clipboard-failed'; exit 4 }
Start-Sleep -Milliseconds 400
[PMWin]::Combo(0x11, 0x56)
Write-Output 'pasted'
${send ? "Start-Sleep -Milliseconds 3000\n[PMWin]::Press(0x0D)\nWrite-Output 'sent'" : ''}
exit 0
} catch { Write-Output ('error: ' + $_.Exception.Message); exit 1 }
`;
}

/* ---------- WhatsApp Web inside PHARMAMITRA (default) ----------
   A separate window (it keeps its login, so the QR code is scanned only once) opens the customer's chat on web.whatsapp.com.
   The program itself pastes the bill PDF into that page, types the message under it and waits for you to press Send.
   Nothing depends on which Windows window has the keyboard focus, so it works the same on every computer. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let waWin = null, waQuit = false, waUserClosed = false;
app.on('before-quit', () => { waQuit = true; });
function getWaWin() {
  if (waWin && !waWin.isDestroyed()) return waWin;
  waWin = new BrowserWindow({ width: 1100, height: 780, show: false, title: 'WhatsApp – PHARMAMITRA', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { partition: 'persist:pmwhatsapp', contextIsolation: true, nodeIntegration: false, sandbox: true } });
  waWin.setMenuBarVisibility(false);
  const wc = waWin.webContents;
  wc.setUserAgent(wc.getUserAgent().replace(/\s?Electron\/[\d.]+/, '').replace(/\s?pharmamitra\/[\d.]+/i, ''));
  wc.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-prevent-unload', (ev) => ev.preventDefault()); // never let the page ask "leave site?"
  // Clicking X only HIDES the WhatsApp window (the login stays alive and the button keeps working); it is really closed only when the program quits
  waWin.on('close', (e) => { if (!waQuit) { e.preventDefault(); waUserClosed = true; waWin.hide(); } });
  waWin.on('closed', () => { waWin = null; });
  return waWin;
}

const WA_COMPOSER = "(function(){return !!document.querySelector('footer [contenteditable=\"true\"]')})()";
const WA_INVALID = "(function(){var t=(document.body&&document.body.innerText)||'';return /invalid/i.test(t)&&/phone number/i.test(t)})()";
const WA_PREVIEW = "(function(){return !!document.querySelector('[data-icon=\"send\"],[aria-label=\"Send\"]')})()";
const WA_FOCUS_COMPOSER = "(function(){var c=document.querySelector('footer [contenteditable=\"true\"]');if(c){c.focus();return true}return false})()";
const WA_FOCUS_CAPTION = "(function(){var l=[].slice.call(document.querySelectorAll('[contenteditable=\"true\"]')).filter(function(e){return !e.closest('footer')&&e.offsetParent!==null});if(l.length){l[l.length-1].focus();return true}return false})()";
const WA_CLICK_SEND = "(function(){var i=document.querySelector('[data-icon=\"send\"]');var b=i&&(i.closest('button')||i.closest('[role=button]')||i);if(b){b.click();return true}return false})()";
const WA_CLICK_ATTACH = "(function(){var i=document.querySelector('[data-icon=\"plus\"],[data-icon=\"attach-menu-plus\"],[data-icon=\"clip\"]');var b=i&&(i.closest('button')||i.closest('[role=button]')||i);if(b){b.click();return true}return false})()";

/* second way to attach: give the file straight to WhatsApp's own "Document" file box (Chromium DevTools protocol) */
async function waAttachByFileBox(wc, file, ev) {
  await ev(WA_CLICK_ATTACH); await sleep(900);
  const d = wc.debugger; let attached = false;
  try {
    d.attach('1.3'); attached = true;
    const doc = await d.sendCommand('DOM.getDocument', { depth: 0 });
    const r = await d.sendCommand('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    const ids = r.nodeIds || []; let pick = null;
    for (const id of ids) {
      const a = (await d.sendCommand('DOM.getAttributes', { nodeId: id })).attributes || [];
      const i = a.indexOf('accept'); const acc = i >= 0 ? a[i + 1] : '';
      if (acc === '*' || acc === '') pick = id;
    }
    if (!pick && ids.length) pick = ids[0];
    if (!pick) return false;
    await d.sendCommand('DOM.setFileInputFiles', { nodeId: pick, files: [file] });
  } finally { if (attached) { try { d.detach(); } catch (e) {} } }
  for (let k = 0; k < 20; k++) { await sleep(400); if (await ev(WA_PREVIEW)) return true; }
  return false;
}

async function waWeb(p, text, file, send, res) {
  const w = getWaWin(), wc = w.webContents;
  const ev = (code) => wc.executeJavaScript(code, true).catch(() => null);
  waUserClosed = false;
  res.opened = 'web'; w.show(); w.focus();
  const textOnly = !file && !!text;
  const url = p ? 'https://web.whatsapp.com/send?phone=' + p + (textOnly ? '&text=' + encodeURIComponent(text) : '') : 'https://web.whatsapp.com/';
  try { await wc.loadURL(url); }
  catch (e) { if (/ERR_INTERNET|ERR_NAME_NOT|ERR_NETWORK|ERR_CONNECTION|ERR_PROXY|ERR_TIMED/.test(String((e && e.message) || e))) { res.step = 'offline'; return res; } }
  if (!p) { if (textOnly) { clipboard.writeText(text); res.textCopied = true; } res.step = 'manual'; return res; }          // no number: the person chooses the contact (the PDF is on the clipboard)
  // wait for the chat box. On the very first use the QR code must be scanned: allow 2.5 minutes.
  let ready = false; const end = Date.now() + 150000;
  while (Date.now() < end) {
    if (w.isDestroyed() || waUserClosed) { res.step = 'window-closed'; return res; }
    if (await ev(WA_COMPOSER)) { ready = true; break; }
    if (await ev(WA_INVALID)) { res.step = 'invalid-number'; return res; }
    await sleep(500);
  }
  if (!ready) { res.step = 'login-timeout'; return res; }
  res.found = true; logLine('whatsapp', 'web: chat is open');
  await sleep(1500);
  if (!file) {                                          // message only (fast): the text came in the link, just wait for it to appear
    await sleep(600);
    if (send) { res.sent = !!(await ev(WA_CLICK_SEND)); }
    res.pasted = true; res.step = res.sent ? 'sent' : 'ready'; w.focus();
    return res;
  }
  let preview = false;
  if (res.copied) {                                     // way 1: paste the copied PDF into the chat box
    for (let i = 0; i < 2 && !preview; i++) {
      await ev(WA_FOCUS_COMPOSER); await sleep(300); wc.paste();
      for (let k = 0; k < 20 && !preview; k++) { await sleep(400); preview = !!(await ev(WA_PREVIEW)); }
    }
    logLine('whatsapp', 'web: paste ' + (preview ? 'worked' : 'did not show the preview'));
  }
  if (!preview) {                                       // way 2: WhatsApp's own file box
    try { preview = await waAttachByFileBox(wc, file, ev); } catch (e) { logLine('whatsapp', 'web: file-box way failed: ' + ((e && e.message) || e)); }
    logLine('whatsapp', 'web: file box ' + (preview ? 'worked' : 'did not show the preview'));
  }
  if (!preview) { res.step = 'no-preview'; return res; }
  await sleep(700);
  if (text) { await ev(WA_FOCUS_CAPTION); await sleep(250); await wc.insertText(text); }
  res.pasted = true; res.step = 'ready';
  if (send) { await sleep(900); res.sent = !!(await ev(WA_CLICK_SEND)); if (res.sent) res.step = 'sent'; }
  w.focus();
  return res;
}

ipcMain.handle('pm:wa', async (_e, phone, text, file, opt) => {
  opt = opt || {};
  const res = { copied: false, opened: '', pasted: false, sent: false, found: false, step: '' };
  if (file && ROOT && path.resolve(file).startsWith(path.resolve(ROOT)) && fs.existsSync(file)) {
    if (process.platform === 'win32') {
      res.copied = await new Promise((ok) => {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', "Add-Type -AssemblyName System.Windows.Forms; $c=New-Object System.Collections.Specialized.StringCollection; [void]$c.Add('" + file.replace(/'/g, "''") + "'); [System.Windows.Forms.Clipboard]::SetFileDropList($c)"],
          { windowsHide: true, timeout: 20000 }, (err) => ok(!err));
      });
    }
    if (!res.copied) shell.showItemInFolder(file);
  }
  let p = String(phone || '').replace(/\D/g, '');
  if (p.length === 11 && p[0] === '0') p = p.slice(1);
  if (p.length === 10) p = '91' + p;
  const q = encodeURIComponent(text || '');
  const app1 = 'whatsapp://send?' + (p ? 'phone=' + p + '&' : '') + 'text=' + q;
  const web = p ? 'https://wa.me/' + p + '?text=' + q : 'https://web.whatsapp.com/';
  if (opt.mode !== 'app') {                              // WhatsApp Web inside PHARMAMITRA (default)
    try { await waWeb(p, text, file, opt.send === true, res); } catch (e) { res.step = 'error'; logLine('whatsapp', 'web error: ' + ((e && e.stack) || e)); }
    logLine('whatsapp', 'web result: ' + JSON.stringify(res));
    return res;
  }
  res.opened = 'app';
  try { await shell.openExternal(app1); } catch (e) { res.opened = 'web'; try { await shell.openExternal(web); } catch (x) { res.opened = ''; } }
  logLine('whatsapp', 'to=' + (p || '(none)') + ' opened=' + res.opened + ' pdf=' + (file ? path.basename(file) : '(none)') + ' clipboard=' + res.copied);

  // Attach the PDF without the person touching the keyboard (needs: Windows, a phone number so the right chat opens, the PDF)
  if (process.platform === 'win32' && res.copied && p && opt.paste !== false && res.opened) {
    const wait = Math.max(1500, Math.min(20000, parseInt(opt.wait, 10) || 5000));
    const script = waScript(file, wait, opt.send === true);
    const out = await new Promise((ok) => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
        { windowsHide: true, timeout: 90000 }, (err, stdout, stderr) => ok({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(stdout || '').trim(), err: String(stderr || '').trim() }));
    });
    const lines = out.out.split(/\r?\n/).filter(Boolean);
    res.step = lines[lines.length - 1] || (out.err ? 'error' : '');
    res.found = out.code !== 2;
    res.pasted = out.code === 0;
    res.sent = out.code === 0 && opt.send === true;
    logLine('whatsapp', 'helper exit=' + out.code + ' steps=[' + lines.join(' > ') + ']' + (out.err ? ' stderr=' + out.err.slice(0, 300) : ''));
  }
  return res;
});

/* ---------- window ---------- */
const lock = app.requestSingleInstanceLock();
if (!lock) { app.quit(); }
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    try { fs.unlinkSync(path.join(app.getPath('userData'), 'google.dat')); } catch (e) {} // Google was removed completely - delete any old saved sign-in
    try { ROOT = pickRoot(); migrateBackups(); }
    catch (e) { dialog.showErrorBox('PHARMAMITRA', String(e.message || e)); return app.quit(); }
    win = new BrowserWindow({
      width: 1366, height: 820, minWidth: 900, minHeight: 600, show: false, title: 'PHARMAMITRA',
      icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false }
    });
    win.setMenuBarVisibility(false);
    win.on('closed', () => { try { if (waWin && !waWin.isDestroyed()) waWin.destroy(); } catch (e) {} });
    win.once('ready-to-show', () => { win.maximize(); win.show(); });
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('file://')) { ev.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
    win.on('page-title-updated', (ev) => { /* let the app set bill names as titles while printing */ });
    win.loadFile(path.join(__dirname, 'index.html'));
  });
  app.on('window-all-closed', () => app.quit());
}
