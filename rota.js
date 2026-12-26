// Localização dos endereços (ViaCEP + Nominatim) e ordem das paradas (OSRM).
import { ler, gravar } from './db.js';

const espera = ms => new Promise(r => setTimeout(r, ms));
async function json(url, ms = 15000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('Serviço respondeu ' + r.status);
  return r.json();
}

export async function buscarCep(cep) {
  const n = cep.replace(/\D/g, '');
  if (n.length !== 8) return null;
  const r = await json(`https://viacep.com.br/ws/${n}/json/`);
  return r.erro ? null : { rua: r.logradouro, bairro: r.bairro, cidade: r.localidade, uf: r.uf };
}

export const chaveEndereco = p => [p.rua, p.numero, p.bairro, p.cidade, p.cep].join('|')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');

let ultima = 0;
async function nominatim(params) {
  // Regra do serviço público: no máximo 1 consulta por segundo.
  await espera(Math.max(0, 1100 - (Date.now() - ultima)));
  ultima = Date.now();
  const q = new URLSearchParams({ format: 'jsonv2', limit: 1, countrycodes: 'br', addressdetails: 1, ...params });
  return (await json('https://nominatim.openstreetmap.org/search?' + q))[0];
}

// Devolve {lat,lng,geo} ou null. geo = 'exato' (achou o número) ou 'aproximado' (só a rua).
export async function geocodificar(p) {
  const cache = (await ler('geocache')) || {}, k = chaveEndereco(p);
  if (cache[k]) return cache[k];
  if (!p.rua || !(p.cidade || p.cep)) return null;
  const base = { city: p.cidade || '', state: p.uf || 'SP' };
  const numero = /^\d/.test(p.numero || '') ? p.numero + ' ' : '';
  let r = await nominatim({ ...base, street: numero + p.rua });
  if (!r && numero) r = await nominatim({ ...base, street: p.rua });
  if (!r) r = await nominatim({ q: [p.rua, p.bairro, p.cidade, p.uf].filter(Boolean).join(', ') });
  if (!r || ['city', 'town', 'municipality', 'state', 'suburb'].includes(r.addresstype)) return null;
  const achado = { lat: +r.lat, lng: +r.lon, geo: r.address?.house_number ? 'exato' : 'aproximado' };
  cache[k] = achado;
  await gravar('geocache', cache);
  return achado;
}

export function reta(a, b) {
  const rad = x => x * Math.PI / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h)); // metros
}

// Matriz de tempos e distâncias pelas ruas, pedida em blocos (até 100 pontos por consulta).
export async function matriz(pontos, progresso = () => {}) {
  const n = pontos.length, B = 50;
  const tempo = [...Array(n)].map(() => Array(n).fill(0)), dist = tempo.map(l => [...l]);
  const blocos = [];
  for (let i = 0; i < n; i += B) blocos.push([...Array(Math.min(B, n - i)).keys()].map(j => i + j));
  let feito = 0;
  for (const o of blocos) for (const d of blocos) {
    const idx = o === d ? o : [...o, ...d];
    const coords = idx.map(i => `${pontos[i].lng},${pontos[i].lat}`).join(';');
    let url = `https://router.project-osrm.org/table/v1/driving/${coords}?annotations=duration,distance`;
    if (o !== d) url += `&sources=${o.map((_, i) => i).join(';')}&destinations=${d.map((_, i) => o.length + i).join(';')}`;
    if (feito) await espera(1100);
    const r = await json(url, 30000);
    o.forEach((a, x) => d.forEach((b, y) => {
      tempo[a][b] = r.durations[x][y] ?? 1e7;
      dist[a][b] = r.distances[x][y] ?? 1e7;
    }));
    progresso(++feito / blocos.length ** 2);
  }
  return { tempo, dist };
}

// Ponto 0 = partida. Vizinho mais próximo + melhorias (inverter e mover trechos).
export function ordenar(custo) {
  const n = custo.length, rota = [0], livres = new Set([...Array(n).keys()].slice(1));
  while (livres.size) {
    const atual = rota.at(-1);
    let melhor;
    for (const i of livres) if (melhor === undefined || custo[atual][i] < custo[atual][melhor]) melhor = i;
    rota.push(melhor); livres.delete(melhor);
  }
  const total = r => { let s = 0; for (let i = 1; i < r.length; i++) s += custo[r[i - 1]][r[i]]; return s; };
  let valor = total(rota), mudou = true;
  const inicio = Date.now();
  const tentar = nova => {
    const v = total(nova);
    if (v < valor - 1e-6) { rota.splice(0, n, ...nova); valor = v; mudou = true; }
  };
  while (mudou && Date.now() - inicio < 4000) {
    mudou = false;
    for (let i = 1; i < n - 1; i++)
      for (let j = i + 1; j < n; j++)
        tentar([...rota.slice(0, i), ...rota.slice(i, j + 1).reverse(), ...rota.slice(j + 1)]);
    for (let tam = 1; tam <= 3; tam++)
      for (let i = 1; i + tam <= n; i++) {
        const resto = [...rota], trecho = resto.splice(i, tam);
        for (let j = 1; j <= resto.length; j++)
          if (j !== i) tentar([...resto.slice(0, j), ...trecho, ...resto.slice(j)]);
        if (Date.now() - inicio > 4000) break;
      }
  }
  return rota;
}

// Recebe a partida e os pacotes com coordenadas. Pacotes no mesmo ponto viram uma parada.
export async function planejar(origem, pacotes, progresso) {
  const grupos = [];
  for (const p of pacotes) {
    const g = grupos.find(g => reta(g, p) < 25);
    g ? g.ids.push(p.id) : grupos.push({ lat: p.lat, lng: p.lng, ids: [p.id] });
  }
  const pontos = [origem, ...grupos];
  let m, fonte = 'ruas';
  try {
    if (pontos.length > 200) throw new Error('muitos pontos');
    m = await matriz(pontos, progresso);
  } catch {
    fonte = 'linha reta';
    const dist = pontos.map(a => pontos.map(b => reta(a, b) * 1.3));
    m = { dist, tempo: dist.map(l => l.map(d => d / 6)) }; // ~22 km/h
  }
  const ordem = ordenar(m.tempo);
  let metros = 0, segundos = 0;
  for (let i = 1; i < ordem.length; i++) { metros += m.dist[ordem[i - 1]][ordem[i]]; segundos += m.tempo[ordem[i - 1]][ordem[i]]; }
  return { ids: ordem.slice(1).flatMap(i => pontos[i].ids), km: metros / 1000, min: segundos / 60, paradas: grupos.length, fonte };
}
