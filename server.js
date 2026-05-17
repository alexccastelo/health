'use strict';

const express = require('express');
const path    = require('path');
const db      = require('./database');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Helpers ───────────────────────────────────────────────────────────────────

const ok   = (res, data)         => res.json({ ok: true, data });
const fail = (res, msg, code=400) => res.status(code).json({ ok: false, error: msg });

// ── Pesagens ──────────────────────────────────────────────────────────────────

// GET /api/weights — lista todas
app.get('/api/weights', (req, res) => {
  try {
    ok(res, db.getWeights());
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// POST /api/weights — insere ou atualiza (upsert por data)
app.post('/api/weights', (req, res) => {
  const { date, weight } = req.body;
  if (!date || typeof weight !== 'number' || weight < 20 || weight > 300) {
    return fail(res, 'Campos inválidos: date (YYYY-MM-DD) e weight (20–300).');
  }
  try {
    ok(res, db.upsertWeight(date, weight));
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// PUT /api/weights/:id — edita por id
app.put('/api/weights/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { date, weight } = req.body;
  if (!id || !date || typeof weight !== 'number' || weight < 20 || weight > 300) {
    return fail(res, 'Campos inválidos.');
  }
  try {
    const row = db.updateWeight(id, date, weight);
    if (!row) return fail(res, 'Pesagem não encontrada.', 404);
    ok(res, row);
  } catch (e) {
    fail(res, e.message, 409);
  }
});

// DELETE /api/weights/:id
app.delete('/api/weights/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return fail(res, 'ID inválido.');
  try {
    const deleted = db.deleteWeight(id);
    if (!deleted) return fail(res, 'Pesagem não encontrada.', 404);
    ok(res, { id });
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// ── Meta ──────────────────────────────────────────────────────────────────────

// GET /api/goal
app.get('/api/goal', (req, res) => {
  try {
    ok(res, db.getGoal());
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// POST /api/goal
app.post('/api/goal', (req, res) => {
  const { targetWeight, targetDate } = req.body;
  if (typeof targetWeight !== 'number' || targetWeight < 20 || !targetDate) {
    return fail(res, 'Campos inválidos: targetWeight e targetDate.');
  }
  try {
    ok(res, db.setGoal(targetWeight, targetDate));
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// DELETE /api/goal
app.delete('/api/goal', (req, res) => {
  try {
    db.deleteGoal();
    ok(res, null);
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// ── Utilitários ───────────────────────────────────────────────────────────────

// GET /api/export — baixa JSON completo
app.get('/api/export', (req, res) => {
  try {
    const payload = {
      exportedAt: new Date().toISOString(),
      weights: db.getWeights(),
      goal: db.getGoal(),
    };
    const filename = `evolucao-peso-${new Date().toISOString().slice(0,10)}.json`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(payload, null, 2));
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// POST /api/import — substitui todos os dados
app.post('/api/import', (req, res) => {
  const { weights, goal } = req.body;
  if (!Array.isArray(weights)) {
    return fail(res, 'Formato inválido: campo weights deve ser array.');
  }
  try {
    db.replaceAllWeights(weights);
    if (goal && typeof goal.targetWeight === 'number' && goal.targetDate) {
      db.setGoal(goal.targetWeight, goal.targetDate);
    } else {
      db.deleteGoal();
    }
    ok(res, { imported: weights.length });
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// POST /api/reset — restaura seed data
app.post('/api/reset', (req, res) => {
  try {
    db.resetToSeed();
    ok(res, { reset: true });
  } catch (e) {
    fail(res, e.message, 500);
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

(async () => {
  await db.init();
  app.listen(PORT, () => {
    console.log(`\n  ✦ Health Dashboard rodando em http://localhost:${PORT}\n`);
  });
})();
