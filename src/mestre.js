// Envio da ficha ao mestre por IA. Só existe quando é o próprio site do mestre que serve esta página:
// ele inclui <meta name="mestre" content="/caminho"> no HTML. No GitHub Pages ou no arquivo local, não há envio.
// Modo de edição: o site também inclui <script type="application/json" id="ficha-do-mestre">{save}</script>.
import { exportJson, importJson } from './state.js';

const TIMEOUT_MS = 15_000;
const SEM_RESPOSTA = 'O mestre não respondeu. Tente de novo ou baixe o save (.json).';

const eCaminho = (v) => typeof v === 'string' && /^\/[\w-][\w\-/]*$/.test(v);
const ePaginaDeEdicao = (v) => typeof v === 'string' && /^\/criador\?ficha=[\w-]+$/.test(v);

/** Caminho que recebe fichas, ou null. Só aceita caminho do mesmo site, para a ficha nunca ir a outro lugar. */
export function mestrePath(doc) {
  const path = doc.querySelector('meta[name="mestre"]')?.getAttribute('content') ?? '';
  return eCaminho(path) ? path : null;
}

/** Save que o mestre pôs na página para editar: resultado de importJson, ou null se não há edição. */
export function fichaDoMestre(doc) {
  const el = doc.querySelector('script#ficha-do-mestre[type="application/json"]');
  return el ? importJson(el.textContent) : null;
}

/**
 * Storage do rascunho da edição, com a mesma cara do localStorage para saveState/loadState.
 * Ignora a chave pedida e usa uma própria por caminho de envio, para nunca tocar no rascunho de outro personagem.
 * Se o sessionStorage falhar (cota, por causa do retrato), segue só na memória.
 */
export function storageDaEdicao(session, path) {
  const key = `lim-ficha-edicao:${path}`;
  let memoria = null;
  return {
    getItem() {
      if (memoria != null) return memoria;
      try { return session?.getItem(key) ?? null; } catch { return null; }
    },
    setItem(_, value) {
      memoria = value;
      try { session?.setItem(key, value); } catch { /* fica só na memória */ }
    },
    removeItem() {
      memoria = null;
      try { session?.removeItem(key); } catch { /* nada a apagar */ }
    },
  };
}

/** Ao abrir a edição: o rascunho desta aba, se houver; senão o save do mestre, no primeiro passo. */
export function estadoDaEdicao(rascunho, salvo) {
  const r = importJson(rascunho.getItem() ?? '');
  return r.ok ? r.state : { ...salvo, slide: 0 };
}

/** Compara os campos de duas fichas, sem depender da ordem. */
export function mesmosValores(a, b) {
  const nomes = Object.keys(a);
  return nomes.length === Object.keys(b).length && nomes.every((n) => a[n] === b[n]);
}

/**
 * Envia o save. Devolve { ok, message }, com um item por linha; nunca lança.
 * No sucesso, `caminho` (próximo envio) e `editar` (endereço da página) só vêm se forem do próprio site.
 */
export async function sendToMestre(path, state, fetchFn = fetch, sucesso = 'Ficha enviada ao mestre.') {
  let res;
  let body;
  try {
    res = await fetchFn(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: exportJson(state),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await res.json();
  } catch {
    return { ok: false, message: SEM_RESPOSTA };
  }
  if (res.ok && body?.ok === true) {
    const avisos = Array.isArray(body.avisos) ? body.avisos : [];
    const out = { ok: true, message: [sucesso, ...avisos].join('\n') };
    if (eCaminho(body.caminho)) out.caminho = body.caminho;
    if (ePaginaDeEdicao(body.editar)) out.editar = body.editar;
    return out;
  }
  const problemas = Array.isArray(body?.problemas) ? body.problemas : [];
  return { ok: false, message: problemas.length ? problemas.join('\n') : SEM_RESPOSTA };
}
