import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mestrePath, sendToMestre } from '../src/mestre.js';
import { createState, setValue, importJson } from '../src/state.js';

const doc = (content) => ({ querySelector: () => (content == null ? null : { getAttribute: () => content }) });
const reply = (status, body) => async () => ({ ok: status < 400, json: async () => body });
const state = setValue(createState(), 'Character Name', 'Íris');

test('mestrePath: sem a marca do site do mestre não há envio', () => {
  assert.equal(mestrePath(doc(null)), null);
  assert.equal(mestrePath(doc('/api/fichas')), '/api/fichas');
});

test('mestrePath recusa endereços de fora do site', () => {
  for (const url of ['https://exemplo.com/x', '//exemplo.com/x', '/\\exemplo.com', 'javascript:alert(1)', '', '/']) {
    assert.equal(mestrePath(doc(url)), null, url);
  }
});

test('sendToMestre envia um save que o próprio site consegue reabrir', async () => {
  let sent;
  const r = await sendToMestre('/api/fichas', state, async (path, opts) => {
    sent = { path, ...opts };
    return { ok: true, json: async () => ({ ok: true, avisos: ['O tema "x" está sem Busca.'] }) };
  });
  assert.equal(sent.path, '/api/fichas');
  assert.equal(sent.method, 'POST');
  assert.equal(sent.headers['Content-Type'], 'application/json');
  assert.deepEqual(importJson(sent.body).state.values, state.values);
  assert.deepEqual(r, { ok: true, message: 'Ficha enviada ao mestre.\nO tema "x" está sem Busca.' });
});

test('sendToMestre mostra o que o mestre pediu para corrigir', async () => {
  const r = await sendToMestre('/a', state, reply(422, { ok: false, problemas: ['Falta A.', 'Falta B.'] }));
  assert.deepEqual(r, { ok: false, message: 'Falta A.\nFalta B.' });
});

test('sendToMestre trata queda de rede e resposta estranha', async () => {
  const cases = [
    async () => { throw new TypeError('rede'); },
    async () => ({ ok: true, json: async () => { throw new SyntaxError('html'); } }),
    reply(500, null),
    reply(200, {}),
  ];
  for (const f of cases) {
    const r = await sendToMestre('/a', state, f);
    assert.equal(r.ok, false);
    assert.match(r.message, /não respondeu/);
  }
});
