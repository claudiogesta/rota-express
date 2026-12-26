// Armazenamento local (IndexedDB). Nada daqui sai do celular.
let conexao;
function abrir() {
  return conexao ||= new Promise((ok, erro) => {
    const r = indexedDB.open('rota-express', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('pacotes', { keyPath: 'id' });
      r.result.createObjectStore('rotas', { keyPath: 'id' });
      r.result.createObjectStore('kv');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}
async function op(loja, modo, fn) {
  const db = await abrir();
  return new Promise((ok, erro) => {
    const t = db.transaction(loja, modo);
    const req = fn(t.objectStore(loja));
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => erro(t.error);
  });
}
export const todos = loja => op(loja, 'readonly', s => s.getAll());
export const salvar = (loja, obj) => op(loja, 'readwrite', s => s.put(obj));
export const apagar = (loja, id) => op(loja, 'readwrite', s => s.delete(id));
export const limpar = loja => op(loja, 'readwrite', s => s.clear());
export const ler = chave => op('kv', 'readonly', s => s.get(chave));
export const gravar = (chave, valor) => op('kv', 'readwrite', s => s.put(valor, chave));
