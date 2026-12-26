import * as db from './db.js';
import { ico } from './icones.js';
import { extrair } from './parser.js';
import { preparar, lerCodigoBarras, reconhecer } from './ocr.js';
import { planejar, geocodificar, buscarCep, chaveEndereco, reta } from './rota.js';

const $ = s => document.querySelector(s);
const tela = $('#tela');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROTULO = { pendente: 'PENDENTE', entregue: 'ENTREGUE', nao: 'NÃO ENTREGUE' };
const MOTIVOS = ['Destinatário ausente', 'Endereço não localizado', 'Endereço incorreto', 'Recusa do recebimento', 'Outro motivo'];
let pacotes = [], plano = null, cfg = { nome: '', cidade: 'Barueri', uf: 'SP', nav: 'google', veiculo: 'driving', contraste: true };
let posicao = null, filtro = 'todas', busca = '', mapa = null;

function avisar(msg, ms = 3500) {
  const a = $('#aviso'); a.textContent = msg; a.style.display = 'block';
  clearTimeout(a.t); a.t = setTimeout(() => a.style.display = 'none', ms);
}
const ordenados = () => [...pacotes].sort((a, b) => (a.ordem ?? 1e9) - (b.ordem ?? 1e9) || a.criado - b.criado);
const pendentes = () => ordenados().filter(p => p.status === 'pendente');
const endereco = p => `${p.rua}${p.numero ? ', ' + p.numero : ''}${p.complemento ? ' - ' + p.complemento : ''}`;
const completo = p => [endereco(p), p.bairro, p.cidade, p.uf, p.cep].filter(Boolean).join(', ');

async function guardar(p) {
  await db.salvar('pacotes', p);
  const i = pacotes.findIndex(x => x.id === p.id);
  i < 0 ? pacotes.push(p) : pacotes[i] = p;
}
async function marcarDesatualizada() {
  if (plano) { plano.velha = true; await db.gravar('plano', plano); }
}
const localizacao = () => new Promise((ok, erro) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition(p => ok(posicao = { lat: p.coords.latitude, lng: p.coords.longitude }), erro, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 })
  : erro(new Error('sem GPS')));

// ---------- navegação externa ----------
const destino = p => p.lat && p.geo !== 'aproximado' ? `${p.lat},${p.lng}` : completo(p);
function linkNavegar(p) {
  if (cfg.nav === 'waze') return 'https://waze.com/ul?navigate=yes&' + (p.lat && p.geo !== 'aproximado' ? `ll=${p.lat},${p.lng}` : `q=${encodeURIComponent(completo(p))}`);
  return 'https://www.google.com/maps/dir/?' + new URLSearchParams({ api: 1, destination: destino(p), travelmode: cfg.veiculo });
}
function linkVarias(lista) {
  const q = { api: 1, destination: destino(lista.at(-1)), travelmode: cfg.veiculo };
  if (lista.length > 1) q.waypoints = lista.slice(0, -1).map(destino).join('|');
  return 'https://www.google.com/maps/dir/?' + new URLSearchParams(q);
}
const botaoNavegar = (p, texto) => `<a class="botao" target="_blank" rel="noopener" href="${esc(linkNavegar(p))}">${ico('navegar')} ${texto}</a>`;

// ---------- telas ----------
const telas = {};

telas.inicio = () => {
  const n = s => pacotes.filter(p => p.status === s).length;
  const total = pacotes.length, feitas = n('entregue'), tentadas = feitas + n('nao'), prox = pendentes()[0];
  const pct = total ? Math.round(tentadas / total * 100) : 0;
  const enderecos = new Set(pacotes.map(chaveEndereco)).size;
  const dado = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
  const card = (v, t, c, f) => `<a class="num ${c}" href="#pacotes" data-filtro="${f}"><b>${v}</b><span>${t}</span></a>`;
  const acao = (href, icone, t) => `<a class="acao" href="${href}">${ico(icone)}<span>${t}</span></a>`;
  const hora = new Date().getHours(), ola = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  tela.innerHTML = `<h1>${ola}${cfg.nome ? ', ' + esc(cfg.nome) : ''}</h1>
  <section class="resumo">
    <div class="topo"><div class="anel" style="--p:${pct}"><b>${pct}%</b></div>
      <div><strong>${total ? `${tentadas} de ${total} finalizadas` : 'Nenhuma encomenda ainda'}</strong><small>${enderecos} endereço(s) cadastrado(s)</small></div></div>
    <div class="trio">${dado(plano ? plano.km.toFixed(1) + ' km' : '–', 'distância estimada')}${dado(plano ? Math.round(plano.min) + ' min' : '–', 'sem trânsito')}${dado(plano ? plano.paradas : '–', 'paradas')}</div>
  </section>
  <div class="status">${card(total, 'Total', '', 'todas')}${card(n('pendente'), 'Pendentes', 'pendente', 'pendente')}${card(feitas, 'Entregues', 'entregue', 'entregue')}${card(n('nao'), 'Problemas', 'nao', 'nao')}</div>
  ${plano?.velha ? '<div class="alerta">Houve mudanças. Toque em RECALCULAR ROTA.</div>' : ''}
  ${plano?.fonte === 'linha reta' ? '<div class="alerta">O serviço de ruas não respondeu: a rota atual foi calculada em <b>linha reta</b> (estimativa).</div>' : ''}
  ${prox ? `<section class="card proxima"><span class="rotulo">PRÓXIMA ENTREGA</span><div class="grande">${esc(endereco(prox))}</div>
    <div class="muted">${esc([prox.nome, prox.bairro].filter(Boolean).join(' · '))}</div>
    <div class="linha">${botaoNavegar(prox, 'NAVEGAR')}<a class="botao escuro" href="#entrega">${ico('caminhao')} INICIAR ENTREGAS</a></div></section>`
    : `<a class="botao escuro" href="#entrega">${ico('caminhao')} INICIAR ENTREGAS</a>`}
  <button id="otimizar">${ico('rota')} ${plano ? 'RECALCULAR' : 'OTIMIZAR'} ROTA</button>
  <div class="acoes">${acao('#leitura', 'camera', 'NOVA LEITURA')}${acao('#pacotes', 'pacote', 'MINHAS ENCOMENDAS')}${acao('#historico', 'grafico', 'HISTÓRICO')}</div>`;
  tela.querySelectorAll('[data-filtro]').forEach(a => a.onclick = () => { filtro = a.dataset.filtro; busca = ''; });
  $('#otimizar').onclick = otimizar;
};

async function otimizar() {
  const lista = pendentes();
  if (!lista.length) return avisar('Não há encomendas pendentes.');
  if (!navigator.onLine) return avisar('Sem internet: a ordem atual foi mantida.');
  const botao = $('#otimizar') || $('#recalcular');
  const status = t => botao && (botao.textContent = t);
  botao && (botao.disabled = true);
  try {
    status('Obtendo sua localização…');
    let origem;
    try { origem = await localizacao(); }
    catch { origem = null; }
    let i = 0, falhas = 0;
    for (const p of lista) {
      status(`Localizando endereços ${++i}/${lista.length}…`);
      if (p.lat) continue;
      try {
        const g = await geocodificar(p);
        if (g) await guardar(Object.assign(p, g)); else falhas++;
      } catch { falhas++; }
    }
    const comLocal = lista.filter(p => p.lat);
    if (!comLocal.length) return avisar('Nenhum endereço foi localizado. Abra o pacote e marque o ponto no mapa.', 6000);
    status('Calculando a melhor ordem…');
    const r = await planejar(origem || comLocal[0], comLocal, f => status(`Consultando ruas ${Math.round(f * 100)}%…`));
    const resto = lista.filter(p => !p.lat);
    for (const p of pacotes) if (p.status === 'pendente') p.ordem = null;
    let ordem = 0;
    for (const id of [...r.ids, ...resto.map(p => p.id)]) {
      const p = pacotes.find(x => x.id === id); p.ordem = ++ordem; await guardar(p);
    }
    plano = { km: r.km, min: r.min, paradas: r.paradas, fonte: r.fonte, velha: false };
    await db.gravar('plano', plano);
    const avisos = [];
    if (!origem) avisos.push('GPS indisponível: a rota parte do primeiro pacote');
    if (falhas) avisos.push(`${falhas} endereço(s) não localizado(s), deixados no fim`);
    mostrar();
    avisar(avisos.join('. ') || 'Rota pronta!', 6000);
  } finally {
    if (botao?.isConnected) mostrar();
  }
}

telas.pacotes = () => {
  tela.innerHTML = `<h1>Minhas encomendas</h1>
  <input id="busca" placeholder="Buscar nome, endereço, bairro, CEP ou código" value="${esc(busca)}">
  <select id="filtro">${[['todas', 'Todas'], ['pendente', 'Pendentes'], ['entregue', 'Entregues'], ['nao', 'Não entregues']].map(([v, t]) => `<option value="${v}" ${v === filtro ? 'selected' : ''}>${t}</option>`).join('')}</select>
  <a class="botao claro" href="#form">＋ CADASTRAR MANUALMENTE</a><div id="lista" style="margin-top:12px"></div>`;
  const desenhar = () => {
    const termo = busca.toLowerCase();
    const l = ordenados().filter(p => (filtro === 'todas' || p.status === filtro) && `${p.nome} ${completo(p)} ${p.codigo}`.toLowerCase().includes(termo));
    $('#lista').innerHTML = l.map(p => `<div class="card"><span class="etiqueta ${p.status}">${ROTULO[p.status]}</span> ${p.ordem ? `<b>#${p.ordem}</b>` : ''}
      <div><b>${esc(p.nome || 'Sem nome')}</b></div><div>${esc(endereco(p))}</div><div class="muted">${esc([p.bairro, p.cidade, p.cep, p.codigo].filter(Boolean).join(' · '))}</div>
      ${p.geo === 'aproximado' ? '<div class="muted">⚠️ Localização aproximada (só a rua). Confira no mapa.</div>' : ''}${p.motivo ? `<div class="muted">${esc(p.motivo)}${p.obs ? ': ' + esc(p.obs) : ''}</div>` : ''}
      <div class="linha">${botaoNavegar(p, 'Abrir')}<a class="botao claro" href="#form/${p.id}">✏️ Editar</a></div></div>`).join('') || '<p class="muted">Nenhuma encomenda aqui.</p>';
  };
  $('#busca').oninput = e => { busca = e.target.value; desenhar(); };
  $('#filtro').onchange = e => { filtro = e.target.value; desenhar(); };
  desenhar();
};

const CAMPOS = [['nome', 'Destinatário'], ['cep', 'CEP'], ['rua', 'Rua / avenida'], ['numero', 'Número'], ['complemento', 'Complemento'], ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['uf', 'Estado (UF)'], ['codigo', 'Código de rastreamento']];

function formulario(alvo, dados, faltando, aoSalvar) {
  alvo.innerHTML = `<form class="card">${CAMPOS.map(([k, t]) => `<label>${t}<input name="${k}" value="${esc(dados[k])}" class="${faltando.includes(k) ? 'falta' : ''}" ${k === 'cep' ? 'inputmode="numeric"' : ''} autocomplete="off"></label>`).join('')}
    <button type="button" class="claro" id="cep">🔎 Completar pelo CEP</button><button class="verde">✔ CONFIRMAR E SALVAR</button></form>`;
  const f = alvo.querySelector('form');
  f.oninput = e => e.target.classList.remove('falta');
  alvo.querySelector('#cep').onclick = async () => {
    try {
      const r = await buscarCep(f.elements.cep.value);
      if (!r) return avisar('CEP não encontrado.');
      for (const [k, v] of Object.entries(r)) if (v) { f.elements[k].value = v; f.elements[k].classList.remove('falta'); }
    } catch { avisar('Consulta de CEP indisponível agora.'); }
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, x.trim()]));
    if (!v.rua) return avisar('Preencha pelo menos a rua.');
    v.codigo = v.codigo.toUpperCase(); v.uf = v.uf.toUpperCase();
    const outros = pacotes.filter(p => p.id !== dados.id);
    const mesmoCodigo = v.codigo && outros.find(p => p.codigo === v.codigo);
    const mesmoEndereco = !dados.id && outros.find(p => chaveEndereco(p) === chaveEndereco(v));
    if (mesmoCodigo && !confirm(`Este código já está cadastrado (${mesmoCodigo.nome}). Salvar mesmo assim?`)) return;
    else if (!mesmoCodigo && mesmoEndereco && !confirm(`Já existe pacote neste endereço (${mesmoEndereco.nome}). É outro pacote?`)) return;
    const p = { status: 'pendente', criado: Date.now(), ordem: null, ...dados, ...v, id: dados.id || crypto.randomUUID() };
    if (dados.id && chaveEndereco(dados) !== chaveEndereco(p)) { p.lat = p.lng = p.geo = null; }
    await guardar(p); await marcarDesatualizada();
    avisar('Salvo!'); aoSalvar(p);
  };
}

telas.form = id => {
  const p = pacotes.find(x => x.id === id);
  tela.innerHTML = `<h1>${p ? 'Editar' : 'Nova'} encomenda</h1><div id="f"></div>${p ? `
    <a class="botao claro" href="#mapa/${p.id}">📍 Marcar ponto no mapa</a>
    <button class="claro" id="reabrir">↩️ Voltar para pendente</button><button class="vermelho" id="excluir">Excluir</button>` : ''}`;
  formulario($('#f'), p || { cidade: cfg.cidade, uf: cfg.uf }, [], () => location.hash = '#pacotes');
  if (!p) return;
  $('#reabrir').onclick = async () => { await guardar({ ...p, status: 'pendente', motivo: '', obs: '', quando: null }); await marcarDesatualizada(); location.hash = '#pacotes'; };
  $('#excluir').onclick = async () => {
    if (!confirm('Excluir esta encomenda?')) return;
    await db.apagar('pacotes', p.id); pacotes = pacotes.filter(x => x.id !== p.id); await marcarDesatualizada(); location.hash = '#pacotes';
  };
};

telas.leitura = () => {
  tela.innerHTML = `<h1>Ler etiqueta</h1>
  <p class="muted">Enquadre só a etiqueta, reta e bem iluminada. A foto não fica guardada. Leitor versão 4.</p>
  <label class="botao">📷 TIRAR FOTO<input type="file" accept="image/*" capture="environment" hidden id="camera"></label>
  <label class="botao claro">🖼️ Escolher da galeria<input type="file" accept="image/*" hidden id="galeria"></label>
  <div id="status"></div><div id="resultado"></div>`;
  let arquivo, giro = 0;
  const processar = async () => {
    const s = $('#status'), res = $('#resultado');
    const diz = t => s.innerHTML = `<div class="card">${t}</div>`;
    res.innerHTML = ''; diz('Preparando a imagem… (na 1ª vez o leitor é baixado)');
    try {
      const canvas = await preparar(arquivo, giro, cfg.contraste);
      const barras = await lerCodigoBarras(arquivo);
      const andamento = p => diz(`Lendo a etiqueta… ${Math.round(p * 100)}%`);
      let { texto, confianca } = await reconhecer(canvas, andamento);
      let lido = extrair(texto, barras);
      // Sem rua nem CEP: tenta a foto inteira, sem contraste e deitada para os dois lados.
      const tentativas = [[0, cfg.contraste, false], [0, !cfg.contraste, true], [90, cfg.contraste, true], [270, cfg.contraste, true]];
      for (const [i, [extra, contraste, recortar]] of tentativas.entries()) {
        if (lido.dados.rua || lido.dados.cep || !s.isConnected) break;
        const outro = await reconhecer(await preparar(arquivo, (giro + extra) % 360, contraste, recortar),
          p => diz(`Tentativa ${i + 2}… ${Math.round(p * 100)}%`));
        const nova = extrair(outro.texto, barras);
        if (nova.faltando.length < lido.faltando.length) ({ texto, confianca } = outro, lido = nova);
      }
      if (!s.isConnected) return;
      const { dados, faltando, achouSecao } = lido;
      const completou = [], suspeitos = [];
      if (dados.cep && navigator.onLine) {
        try {
          const r = await buscarCep(dados.cep);
          // Se a rua do CEP não bate com a rua lida, um dos dois foi lido errado.
          const limpa = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
          if (!r || (r.rua && dados.rua && limpa(r.rua) !== limpa(dados.rua))) suspeitos.push('cep', 'rua');
          // O CEP só preenche o que ficou vazio.
          if (r) for (const [k, v] of Object.entries(r)) if (v && !dados[k]) { dados[k] = v; completou.push(k); }
        } catch { /* segue só com o OCR */ }
      }
      const nivel = confianca >= 80 && faltando.length <= 1 ? ['entregue', 'BOA'] : confianca >= 55 ? ['', 'MÉDIA'] : ['nao', 'BAIXA'];
      diz(`<img class="previa" src="${canvas.toDataURL('image/jpeg', .7)}" alt="foto lida">Confiança: <span class="etiqueta ${nivel[0]}">${nivel[1]} ${confianca}%</span>
        ${achouSecao || dados.rua || dados.cep ? '' : '<p class="alerta">Não achei o título DESTINATÁRIO. Confira se os dados não são do remetente.</p>'}
        <p class="muted">Confira todos os campos. Os vermelhos não foram lidos ou precisam de conferência.</p><button class="claro" id="girar">🔄 Girar e ler de novo</button>
        <details><summary>Ver texto lido</summary><pre style="white-space:pre-wrap">${esc(texto)}</pre></details>`);
      $('#girar').onclick = () => { giro = (giro + 90) % 360; processar(); };
      formulario(res, { ...dados, cidade: dados.cidade || '', uf: dados.uf || cfg.uf }, [...faltando.filter(k => !completou.includes(k)), ...suspeitos], () => {
        res.innerHTML = ''; s.innerHTML = `<div class="card">✅ ${pendentes().length} pendente(s) cadastrada(s).<label class="botao">📷 LER PRÓXIMA ENCOMENDA<input type="file" accept="image/*" capture="environment" hidden id="prox"></label></div>`;
        $('#prox').onchange = escolher; scrollTo(0, 0);
      });
    } catch (e) {
      diz(`Não foi possível ler: ${esc(e.message || e)}<a class="botao claro" href="#form">Digitar manualmente</a>`);
    }
  };
  const escolher = e => { arquivo = e.target.files[0]; e.target.value = ''; giro = 0; if (arquivo) processar(); };
  $('#camera').onchange = $('#galeria').onchange = escolher;
};

telas.mapa = id => {
  const alvo = pacotes.find(p => p.id === id), proxima = pendentes()[0];
  tela.innerHTML = `<h1>${alvo ? 'Toque no local da entrega' : 'Mapa'}</h1>
  ${alvo ? `<div class="alerta">${esc(completo(alvo))}</div>` : ''}<div id="mapa"></div>
  ${!alvo && proxima ? botaoNavegar(proxima, 'NAVEGAR ATÉ A PRÓXIMA ENTREGA') : ''}<div id="blocos"></div>
  <p class="muted">Mapa © colaboradores do OpenStreetMap. Trânsito em tempo real aparece apenas no aplicativo de navegação.</p>`;
  if (!window.L) { $('#mapa').innerHTML = '<p class="alerta">Mapa indisponível sem internet. Sua lista continua salva.</p>'; return; }
  mapa = L.map('mapa').setView([-23.5107, -46.8761], 13);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
  const pontos = [];
  for (const p of ordenados().filter(p => p.lat)) {
    const classe = [p.status, p.id === proxima?.id ? 'atual' : '', p.geo === 'aproximado' ? 'aprox' : ''].join(' ');
    L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: `<div class="pino ${classe}">${p.ordem || '•'}</div>`, iconSize: [30, 30] }) })
      .bindPopup(`<b>${esc(p.nome)}</b><br>${esc(endereco(p))}<br><a href="#form/${p.id}">Editar</a>`).addTo(mapa);
    pontos.push([p.lat, p.lng]);
  }
  if (alvo?.lat) mapa.setView([alvo.lat, alvo.lng], 17); else if (pontos.length) mapa.fitBounds(pontos, { padding: [30, 30], maxZoom: 16 });
  if (alvo) mapa.on('click', async e => {
    if (!confirm('Usar este ponto para a entrega?')) return;
    await guardar({ ...alvo, lat: e.latlng.lat, lng: e.latlng.lng, geo: 'manual' }); await marcarDesatualizada(); location.hash = '#pacotes';
  });
  else {
    // Celulares aceitam poucas paradas por link: blocos de 4.
    const l = pendentes().slice(0, 40);
    let html = '';
    for (let i = 0; i < l.length; i += 4) {
      const bloco = l.slice(i, i + 4);
      html += `<a class="botao claro" target="_blank" rel="noopener" href="${esc(linkVarias(bloco))}">Google Maps: paradas ${i + 1} a ${i + bloco.length}</a>`;
    }
    $('#blocos').innerHTML = html;
  }
};

telas.entrega = () => {
  const lista = pendentes(), p = lista[0];
  if (!p) {
    tela.innerHTML = `<h1>Entregas</h1><div class="card">Nenhuma encomenda pendente.</div>${pacotes.length ? '<a class="botao" href="#historico">Encerrar a rota</a>' : '<a class="botao" href="#leitura">Ler etiquetas</a>'}`;
    return;
  }
  const feitas = pacotes.length - lista.length;
  tela.innerHTML = `<h1>Parada ${feitas + 1} de ${pacotes.length}</h1>${plano?.velha ? '<div class="alerta">A rota mudou. Recalcule quando puder.</div>' : ''}
  <div class="card"><div class="grande">${esc(p.nome || 'Sem nome')}</div><div class="grande">${esc(endereco(p))}</div>
  <div>${esc([p.bairro, p.cidade].filter(Boolean).join(' · '))}</div><div>CEP ${esc(p.cep || '–')}</div><div class="muted">${esc(p.codigo)}</div>
  <div class="muted" id="dist"></div></div>
  ${botaoNavegar(p, 'NAVEGAR')}<button class="verde" id="ok">✔ MARCAR COMO ENTREGUE</button><button class="vermelho" id="falha">✖ NÃO FOI POSSÍVEL ENTREGAR</button>
  <div id="motivos" class="card" hidden><label>Motivo<select id="motivo">${MOTIVOS.map(m => `<option>${m}</option>`).join('')}</select></label><label>Observações<textarea id="obs" rows="2"></textarea></label><button class="vermelho" id="confirmar">Confirmar</button></div>
  <div class="linha"><button class="claro" id="pular">⏭ Deixar para depois</button><button class="claro" id="recalcular">🧠 RECALCULAR ROTA</button></div>`;
  const concluir = async dados => {
    await guardar({ ...p, ...dados, quando: Date.now() }); mostrar(); scrollTo(0, 0);
    avisar(dados.status === 'entregue' ? 'Entregue!' : 'Registrado.');
  };
  $('#ok').onclick = e => { e.target.disabled = true; concluir({ status: 'entregue' }); };
  $('#falha').onclick = () => { $('#motivos').hidden = false; $('#motivos').scrollIntoView(); };
  $('#confirmar').onclick = async () => { await marcarDesatualizada(); concluir({ status: 'nao', motivo: $('#motivo').value, obs: $('#obs').value.trim() }); };
  $('#pular').onclick = async () => { await guardar({ ...p, ordem: Math.max(0, ...pacotes.map(x => x.ordem || 0)) + 1 }); await marcarDesatualizada(); mostrar(); };
  $('#recalcular').onclick = otimizar;
  if (p.lat) localizacao().then(o => { const d = $('#dist'); if (d) d.textContent = `Aprox. ${(reta(o, p) / 1000).toFixed(2)} km em linha reta`; }).catch(() => {});
};

telas.historico = async () => {
  const rotas = (await db.todos('rotas')).sort((a, b) => b.id - a.id);
  const horas = m => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}min`;
  const dias = {};
  for (const r of rotas) {
    const d = dias[r.data] ||= { entregues: 0, total: 0, min: 0 };
    d.entregues += r.entregues; d.total += r.total; d.min += r.minutos;
  }
  tela.innerHTML = `<h1>Histórico</h1>
  ${pacotes.length ? '<button id="encerrar">🏁 Encerrar a rota atual</button>' : ''}
  ${rotas.length ? '<h1>Produtividade por dia</h1>' : '<p class="muted">Nenhuma rota encerrada ainda.</p>'}
  ${Object.entries(dias).map(([data, d]) => `<div class="card"><b>${data}</b> · ${d.entregues}/${d.total} entregues (${d.total ? Math.round(d.entregues / d.total * 100) : 0}%)${d.min >= 1 ? ` · ${(d.entregues / d.min * 60).toFixed(1)} por hora` : ''}</div>`).join('')}
  ${rotas.length ? '<h1>Rotas</h1>' : ''}${rotas.map(r => `<div class="card"><b>${r.data}</b><div>${r.total} encomendas · ${r.entregues} entregues · ${r.naoEntregues} não entregues</div>
    <div class="muted">Distância planejada: ${r.km ? r.km.toFixed(1) + ' km' : 'não calculada'} · Tempo entre 1ª e última baixa: ${horas(r.minutos)}</div></div>`).join('')}`;
  const b = $('#encerrar');
  if (b) b.onclick = async () => {
    if (!confirm('Encerrar a rota? Entregues e não entregues vão para o histórico. Pendentes continuam na lista.')) return;
    const feitos = pacotes.filter(p => p.status !== 'pendente');
    if (!feitos.length) return avisar('Nenhuma entrega foi registrada ainda.');
    const t = feitos.map(p => p.quando).filter(Boolean);
    const entregues = feitos.filter(p => p.status === 'entregue').length;
    await db.salvar('rotas', { id: Date.now(), data: new Date().toLocaleDateString('pt-BR'), total: pacotes.length, entregues, naoEntregues: feitos.length - entregues, km: plano?.km || 0, minutos: t.length ? (Math.max(...t) - Math.min(...t)) / 60000 : 0 });
    for (const p of feitos) await db.apagar('pacotes', p.id);
    pacotes = pacotes.filter(p => p.status === 'pendente');
    for (const p of pacotes) await guardar({ ...p, ordem: null });
    plano = null; await db.gravar('plano', null); mostrar();
  };
};

function baixar(nome, texto, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

telas.config = () => {
  const op = (nome, lista) => `<select name="${nome}">${lista.map(([v, t]) => `<option value="${v}" ${cfg[nome] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  tela.innerHTML = `<h1>Ajustes</h1><form class="card">
  <label>Nome do entregador<input name="nome" value="${esc(cfg.nome)}"></label>
  <label>Cidade de operação<input name="cidade" value="${esc(cfg.cidade)}"></label>
  <label>Estado (UF)<input name="uf" maxlength="2" value="${esc(cfg.uf)}"></label>
  <label>Navegação${op('nav', [['google', 'Google Maps'], ['waze', 'Waze']])}</label>
  <label>Veículo no Google Maps${op('veiculo', [['driving', 'Carro'], ['two-wheeler', 'Moto'], ['bicycling', 'Bicicleta'], ['walking', 'A pé']])}</label>
  <label><input type="checkbox" name="contraste" style="width:auto" ${cfg.contraste ? 'checked' : ''}> Melhorar contraste antes da leitura</label>
  <p class="muted">Distâncias em quilômetros. A ordem da rota é calculada com o perfil de carro.</p><button>Salvar ajustes</button></form>
  <div class="card"><b>Backup e dados</b><p class="muted">Os arquivos exportados contêm nomes e endereços. Guarde com cuidado.</p>
  <button class="claro" id="csv">Exportar CSV</button><button class="claro" id="json">Exportar backup (JSON)</button>
  <label class="botao claro">Importar backup<input type="file" accept=".json,application/json" hidden id="importar"></label>
  <button class="vermelho" id="zerar">Apagar todos os dados</button></div>`;
  tela.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target);
    cfg = { ...Object.fromEntries(f), contraste: f.has('contraste') }; await db.gravar('cfg', cfg); avisar('Ajustes salvos.');
  };
  $('#csv').onclick = () => {
    const chaves = [...CAMPOS.map(c => c[0]), 'status', 'motivo', 'obs', 'lat', 'lng'];
    const celula = v => { let s = String(v ?? ''); if (/^[=+@\t]|^-(?!\d)/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    baixar('rota-express.csv', '\ufeff' + [chaves, ...ordenados().map(p => chaves.map(k => p[k]))].map(l => l.map(celula).join(';')).join('\r\n'), 'text/csv');
  };
  $('#json').onclick = async () => baixar('rota-express-backup.json', JSON.stringify({ app: 'rota-express', pacotes, rotas: await db.todos('rotas'), cfg }), 'application/json');
  $('#importar').onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text());
      const valido = p => p && typeof p.id === 'string' && /^[\w-]+$/.test(p.id) && typeof p.rua === 'string' && p.status in ROTULO;
      if (d.app !== 'rota-express' || !Array.isArray(d.pacotes) || !d.pacotes.every(valido)) throw 0;
      if (!confirm('Substituir os dados atuais pelo backup?')) return;
      await db.limpar('pacotes'); await db.limpar('rotas');
      const num = v => Number.isFinite(+v) ? +v : 0;
      for (const p of d.pacotes) await db.salvar('pacotes', { ...p, lat: num(p.lat) || null, lng: num(p.lng) || null, ordem: num(p.ordem) || null });
      for (const r of d.rotas || []) await db.salvar('rotas', { id: num(r.id), data: esc(r.data), total: num(r.total), entregues: num(r.entregues), naoEntregues: num(r.naoEntregues), km: num(r.km), minutos: num(r.minutos) });
      if (d.cfg) await db.gravar('cfg', d.cfg);
      await db.gravar('plano', null); location.reload();
    } catch { avisar('Arquivo de backup inválido.'); }
  };
  $('#zerar').onclick = async () => {
    if (!confirm('Apagar TODAS as encomendas, o histórico e os ajustes?')) return;
    for (const l of ['pacotes', 'rotas', 'kv']) await db.limpar(l);
    location.reload();
  };
};

function mostrar() {
  const [nome, id] = location.hash.slice(1).split('/');
  if (mapa) { mapa.remove(); mapa = null; }
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('ativo', a.hash === '#' + (nome || 'inicio')));
  (telas[nome] || telas.inicio)(id);
}
const rede = () => $('#rede').textContent = navigator.onLine ? '' : 'SEM INTERNET';

addEventListener('hashchange', () => { mostrar(); scrollTo(0, 0); });
addEventListener('online', rede); addEventListener('offline', rede);
try {
  pacotes = await db.todos('pacotes');
  plano = await db.ler('plano');
  cfg = { ...cfg, ...await db.ler('cfg') };
  navigator.storage?.persist?.();
  rede(); mostrar();
} catch (e) {
  tela.innerHTML = '<p class="alerta">Não consegui abrir o armazenamento. Use o Chrome fora do modo anônimo.</p>';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
