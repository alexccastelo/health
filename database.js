'use strict';

const initSqlJs = require('sql.js');
const path = require('path');
const fs   = require('fs');

const DB_PATH = path.join(__dirname, 'health.db');

const SEED_DATA = [
  { date: '2024-04-15', weight: 125.8 },
  { date: '2026-02-15', weight: 130.0 },
  { date: '2026-03-01', weight: 126.0 },
  { date: '2026-03-22', weight: 122.0 },
  { date: '2026-03-29', weight: 122.7 },
  { date: '2026-04-05', weight: 121.8 },
  { date: '2026-04-13', weight: 119.0 },
  { date: '2026-04-19', weight: 118.6 },
  { date: '2026-04-26', weight: 116.3 },
  { date: '2026-05-03', weight: 116.7 },
  { date: '2026-05-10', weight: 115.0 },
];

let db;

// Persiste o banco no disco
function persist() {
  try {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
  } catch (e) {
    console.error('[db] Erro ao persistir:', e.message);
  }
}

// Executa query e retorna todas as linhas como array de objetos
function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

// Executa query e retorna primeira linha ou null
function get(sql, params = []) {
  const rows = all(sql, params);
  return rows[0] || null;
}

// Executa query de escrita
function run(sql, params = []) {
  db.run(sql, params);
}

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
    console.log('[db] Banco carregado de', DB_PATH);
  } else {
    db = new SQL.Database();
    console.log('[db] Novo banco criado.');
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS weights (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      date       TEXT    NOT NULL UNIQUE,
      weight     REAL    NOT NULL,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS goal (
      id            INTEGER PRIMARY KEY CHECK (id = 1),
      target_weight REAL    NOT NULL,
      target_date   TEXT    NOT NULL,
      updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Seed se vazio
  const row = get('SELECT COUNT(*) as n FROM weights');
  if (!row || row.n === 0) {
    for (const r of SEED_DATA) {
      run('INSERT OR IGNORE INTO weights (date, weight) VALUES (?, ?)', [r.date, r.weight]);
    }
    console.log(`[db] Seed: ${SEED_DATA.length} pesagens inseridas.`);
  }

  persist();

  // Persiste a cada 30s e no encerramento
  setInterval(persist, 30000);
  process.on('exit', persist);
  process.on('SIGINT',  () => { persist(); process.exit(); });
  process.on('SIGTERM', () => { persist(); process.exit(); });
}

// ── Pesagens ──────────────────────────────────────────────────────────────────

function getWeights() {
  return all('SELECT id, date, weight FROM weights ORDER BY date ASC');
}

function upsertWeight(date, weight) {
  const existing = get('SELECT id FROM weights WHERE date = ?', [date]);
  if (existing) {
    run('UPDATE weights SET weight = ? WHERE date = ?', [weight, date]);
  } else {
    run('INSERT INTO weights (date, weight) VALUES (?, ?)', [date, weight]);
  }
  persist();
  return get('SELECT id, date, weight FROM weights WHERE date = ?', [date]);
}

function updateWeight(id, date, weight) {
  const conflict = get('SELECT id FROM weights WHERE date = ? AND id != ?', [date, id]);
  if (conflict) throw new Error(`Já existe uma pesagem em ${date}.`);
  run('UPDATE weights SET date = ?, weight = ? WHERE id = ?', [date, weight, id]);
  persist();
  return get('SELECT id, date, weight FROM weights WHERE id = ?', [id]);
}

function deleteWeight(id) {
  run('DELETE FROM weights WHERE id = ?', [id]);
  persist();
  return true;
}

function replaceAllWeights(rows) {
  run('DELETE FROM weights');
  for (const r of rows) {
    if (!r.date || typeof r.weight !== 'number') continue;
    run('INSERT OR IGNORE INTO weights (date, weight) VALUES (?, ?)', [r.date, r.weight]);
  }
  persist();
}

function resetToSeed() {
  run('DELETE FROM weights');
  run('DELETE FROM goal');
  for (const r of SEED_DATA) {
    run('INSERT OR IGNORE INTO weights (date, weight) VALUES (?, ?)', [r.date, r.weight]);
  }
  persist();
}

// ── Meta ──────────────────────────────────────────────────────────────────────

function getGoal() {
  return get('SELECT target_weight, target_date FROM goal WHERE id = 1');
}

function setGoal(targetWeight, targetDate) {
  run(`
    INSERT INTO goal (id, target_weight, target_date, updated_at)
    VALUES (1, ?, ?, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      target_weight = excluded.target_weight,
      target_date   = excluded.target_date,
      updated_at    = excluded.updated_at
  `, [targetWeight, targetDate]);
  persist();
  return { target_weight: targetWeight, target_date: targetDate };
}

function deleteGoal() {
  run('DELETE FROM goal WHERE id = 1');
  persist();
}

module.exports = {
  init,
  getWeights,
  upsertWeight,
  updateWeight,
  deleteWeight,
  replaceAllWeights,
  resetToSeed,
  getGoal,
  setGoal,
  deleteGoal,
};
