import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mestrePath, sendToMestre, fichaDoMestre, storageDaEdicao, estadoDaEdicao, mesmosValores,
} from '../src/mestre.js';
import { createState, setValue, setSlide, importJson, exportJson, saveState, loadState, clearState } from '../src/state.js';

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

const comFicha = (textContent) => ({ querySelector: () => (textContent == null ? null : { textContent }) });
const sessao = () => {
  const itens = new Map();
  return {
    itens,
    getItem: (k) => itens.get(k) ?? null,
    setItem: (k, v) => itens.set(k, v),
    removeItem: (k) => itens.delete(k),
  };
};

test('fichaDoMestre: sem o script não há edição; save inválido vem com o erro', () => {
  assert.equal(fichaDoMestre(comFicha(null)), null);
  assert.deepEqual(fichaDoMestre(comFicha(exportJson(state))).state.values, state.values);
  assert.equal(fichaDoMestre(comFicha('{')).ok, false);
});

test('storageDaEdicao usa uma chave própria por caminho e nunca a do rascunho comum', () => {
  const s = sessao();
  const rascunho = storageDaEdicao(s, '/api/fichas/abc');
  assert.equal(saveState(rascunho, state), true);
  assert.deepEqual([...s.itens.keys()], ['lim-ficha-edicao:/api/fichas/abc']);
  assert.deepEqual(loadState(storageDaEdicao(s, '/api/fichas/abc')).values, state.values);
  assert.equal(storageDaEdicao(s, '/api/fichas/outra').getItem(), null);
  clearState(rascunho);
  assert.equal(s.itens.size, 0);
  assert.equal(rascunho.getItem(), null);
});

test('storageDaEdicao segue só na memória se o sessionStorage falhar', () => {
  const cheio = () => { throw new Error('QuotaExceededError'); };
  for (const s of [null, { getItem: cheio, setItem: cheio, removeItem: cheio }]) {
    const rascunho = storageDaEdicao(s, '/a');
    assert.equal(saveState(rascunho, state), true);
    assert.deepEqual(loadState(rascunho).values, state.values);
    assert.equal(clearState(rascunho), true);
  }
});

test('estadoDaEdicao: o rascunho da aba vence; sem ele, o save do mestre no primeiro passo', () => {
  const rascunho = storageDaEdicao(sessao(), '/a');
  assert.deepEqual(estadoDaEdicao(rascunho, setSlide(state, 4)), setSlide(state, 0));
  saveState(rascunho, setSlide(setValue(state, 'Player Name', 'Ana'), 3));
  const r = estadoDaEdicao(rascunho, state);
  assert.equal(r.slide, 3);
  assert.equal(r.values['Player Name'], 'Ana');
});

test('mesmosValores ignora a ordem dos campos', () => {
  assert.equal(mesmosValores({ a: '1', b: true }, { b: true, a: '1' }), true);
  assert.equal(mesmosValores({ a: '1' }, { a: '2' }), false);
  assert.equal(mesmosValores({ a: '1' }, { a: '1', b: '2' }), false);
});

test('sendToMestre devolve o novo caminho e endereço só se forem do próprio site', async () => {
  const ok = (extra) => sendToMestre('/a', state, reply(200, { ok: true, ...extra }), 'Salvo.');
  assert.deepEqual(await ok({ caminho: '/api/fichas/n1', editar: '/criador?ficha=n-1' }),
    { ok: true, message: 'Salvo.', caminho: '/api/fichas/n1', editar: '/criador?ficha=n-1' });
  for (const ruim of ['//exemplo.com/x', 'https://exemplo.com/criador?ficha=a', '/criador?ficha=a&b=1', '/outra?ficha=a', 7]) {
    const r = await ok({ caminho: '//exemplo.com/x', editar: ruim });
    assert.deepEqual(r, { ok: true, message: 'Salvo.' }, String(ruim));
  }
});
