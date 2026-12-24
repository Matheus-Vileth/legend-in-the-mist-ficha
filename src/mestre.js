// Envio da ficha ao mestre por IA. Só existe quando é o próprio site do mestre que serve esta página:
// ele inclui <meta name="mestre" content="/caminho"> no HTML. No GitHub Pages ou no arquivo local, não há envio.
import { exportJson } from './state.js';

const TIMEOUT_MS = 15_000;
const SEM_RESPOSTA = 'O mestre não respondeu. Tente de novo ou baixe o save (.json).';

/** Caminho que recebe fichas, ou null. Só aceita caminho do mesmo site, para a ficha nunca ir a outro lugar. */
export function mestrePath(doc) {
  const path = doc.querySelector('meta[name="mestre"]')?.getAttribute('content') ?? '';
  return /^\/[\w-][\w\-/]*$/.test(path) ? path : null;
}

/** Envia o save. Devolve { ok, message }, com um item por linha; nunca lança. */
export async function sendToMestre(path, state, fetchFn = fetch) {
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
    return { ok: true, message: ['Ficha enviada ao mestre.', ...avisos].join('\n') };
  }
  const problemas = Array.isArray(body?.problemas) ? body.problemas : [];
  return { ok: false, message: problemas.length ? problemas.join('\n') : SEM_RESPOSTA };
}
