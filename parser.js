// Transforma o texto lido pelo OCR em campos. Procura pelos títulos e pelo contexto.
const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const UFS = 'AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO';
const CIDADES = ['Barueri', 'Santana de Parnaíba', 'Carapicuíba', 'Osasco', 'Jandira', 'Itapevi', 'Cotia', 'São Paulo'];
const RUA = /^(RUA|R\.|AVENIDA|AV\.?|ALAMEDA|AL\.|TRAVESSA|TV\.|ESTRADA|ESTR\.?|PRACA|PCA\.?|RODOVIA|ROD\.|VIELA|PASSAGEM|LARGO|VIA|CALCADA)\b/;

// Separa só o trecho do destinatário, para nunca pegar dados do remetente.
export function secaoDestinatario(texto) {
  const linhas = texto.split('\n').map(l => l.trim()).filter(Boolean);
  const ini = linhas.findIndex(l => /DESTINA|^DEST\b/.test(semAcento(l)));
  if (ini < 0) {
    const rem = linhas.findIndex(l => /REMETENTE/.test(semAcento(l)));
    return { linhas: rem < 0 ? linhas : linhas.slice(0, rem), achou: false };
  }
  let fim = linhas.findIndex((l, i) => i > ini && /REMETENTE/.test(semAcento(l)));
  return { linhas: linhas.slice(ini, fim < 0 ? linhas.length : fim), achou: true };
}

// Formato J&T/TikTok: "complemento, bairro Rua Tal 75, Cidade, UF, 00000000" em texto corrido.
function formatoCorrido(linhas) {
  // A linha da rua é o ponto de partida: o nome fica logo acima (não depende de ler o título).
  const j = linhas.findIndex(l => /\b(RUA|AVENIDA|AV\.|ALAMEDA|TRAVESSA|ESTRADA|PRACA|RODOVIA|VIELA|PASSAGEM|LARGO)\s/.test(semAcento(l)));
  if (j < 0) return null;
  const titulo = linhas.findIndex(l => /DESTINA/.test(semAcento(l)));
  const ini = titulo >= 0 && titulo < j - 1 ? titulo + 1 : Math.max(0, j - 1);
  const nome = ini < j ? linhas[ini].replace(/^[^\p{L}]+|[^\p{L}.]+$/gu, '').replace(/(\s+\p{L}{1,2})?\s*\|.*$/u, '') : '';
  const t = linhas.slice(ini < j ? ini + 1 : j, j + 3).join(' ').normalize('NFC').replace(/[|\[\]]/g, ' ').replace(/\s+/g, ' ');
  const re = new RegExp(`\\b(RUA|AVENIDA|AV\\.?|ALAMEDA|TRAVESSA|ESTRADA|PRACA|RODOVIA|VIELA|PASSAGEM|LARGO)\\s(.{2,80}?)[ ,]+(\\d{1,6}[A-Z]?|S\\/?N)\\s*,\\s*([A-Z][A-Z ]{2,40}?)\\s*,\\s*(${UFS})\\s*,\\s*(\\d{5})-?\\s?(\\d{3})`, 'd');
  const m = semAcento(t).match(re);
  if (!m) return null;
  const parte = i => t.slice(...m.indices[i]).trim();
  const antes = t.slice(0, m.index).split(',').map(x => x.trim()).filter(Boolean);
  const bairro = antes.pop() || '';
  return { nome, rua: t.slice(m.indices[1][0], m.indices[2][1]).trim(), numero: parte(3), cidade: parte(4), uf: m[5], cep: `${m[6]}-${m[7]}`, bairro, resto: antes };
}

export function extrair(texto, codigoBarras = '') {
  const { linhas, achou } = secaoDestinatario(texto);
  const d = { nome: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cep: '', codigo: codigoBarras };
  const titulo = re => {
    for (let i = 0; i < linhas.length; i++) {
      const m = semAcento(linhas[i]).match(re);
      if (!m) continue;
      const valor = linhas[i].slice(m.index + m[0].length).replace(/^[\s:.\-]+/, '').trim();
      if (valor) return valor;
    }
    return '';
  };

  d.nome = titulo(/^(DESTINATARIO|NOME)\b/) || '';
  if (!d.nome) {
    const i = linhas.findIndex(l => /DESTINAT/.test(semAcento(l)));
    if (i >= 0 && linhas[i + 1] && !/\d|:/.test(linhas[i + 1])) d.nome = linhas[i + 1];
  }
  d.nome = d.nome.replace(/\s*(\(?\+?\d[\d\s()*\-]{6,}|CPF|TEL).*$/i, '').trim();

  // CEP: exige o título "CEP" ou o formato 00000-000 (evita códigos, peso e datas).
  const junto = linhas.join('\n');
  const cep = junto.match(/C\s?E\s?P\s*[:.]?\s*(\d{2}\.?\d{3}-?\s?\d{3})(?!\d)/i)
    || junto.match(/(?<![\d-])(\d{5}-\d{3})(?![\d-])/);
  if (cep) d.cep = cep[1].replace(/\D/g, '').replace(/(\d{5})(\d{3})/, '$1-$2');

  // Etiqueta J&T: "Cidade, SP, 00000000", sem a palavra CEP. Vale mesmo se o resto saiu ruim.
  const fimEndereco = junto.match(new RegExp(`\\b(${UFS})\\b[\\s,.;|]{1,4}(\\d{5})-?\\s?(\\d{3})`));
  if (fimEndereco) { d.uf = fimEndereco[1]; d.cep ||= `${fimEndereco[2]}-${fimEndereco[3]}`; }
  const antesCidade = junto.match(new RegExp(`(?<!\\d)(\\d{1,5})\\s*[,.]\\s*(${CIDADES.join('|')})`, 'i'));
  if (antesCidade) d.numero = antesCidade[1];

  let logradouro = titulo(/\b(ENDERECO|LOGRADOURO)\b/);
  const iRua = linhas.findIndex(l => RUA.test(semAcento(l)));
  if (!logradouro && iRua >= 0) logradouro = linhas[iRua];
  if (logradouro) {
    logradouro = logradouro.replace(/\s*[,\-]?\s*CEP.*$/i, '');
    const partes = logradouro.split(/\s*,\s*|\s+-\s+/);
    d.rua = partes.shift();
    const comNumero = d.rua.match(/^(.*?\D)\s+(?:N[º°o.]*\s*)?(\d{1,6}[A-Za-z]?)$/);
    if (comNumero && !/\b(RUA|VIA)$/i.test(comNumero[1])) { d.rua = comNumero[1].replace(/\s+N[º°o.]*$/i, ''); d.numero = comNumero[2]; }
    else if (partes[0] && /^(N[º°o.]*\s*)?(\d{1,6}[A-Za-z]?|S\/?N)$/i.test(partes[0])) d.numero = partes.shift().replace(/^N[º°o.]*\s*/i, '');
    const resto = partes.filter(p => p && !CIDADES.some(c => semAcento(c) === semAcento(p)) && !new RegExp(`^(${UFS})$`, 'i').test(p));
    if (resto.length) d.complemento = resto.join(', ');
  }
  d.numero = titulo(/^(NUMERO|N[º°])(?![A-Z])/) || d.numero;
  d.complemento = titulo(/\bCOMPLEMENTO\b/) || d.complemento;
  d.bairro = titulo(/\bBAIRRO\b/).split(/\s+(?=CIDADE|CEP)/i)[0];
  d.cidade = titulo(/\b(CIDADE|MUNICIPIO)\b/).split(/\s*[-\/,]\s*|\s+(?=UF|ESTADO|CEP)/i)[0];
  if (!d.cidade) d.cidade = CIDADES.find(c => semAcento(junto).includes(semAcento(c))) || '';
  const uf = junto.match(new RegExp(`(?:UF|ESTADO)\\s*[:.]?\\s*(${UFS})\\b`, 'i'))
    || junto.match(new RegExp(`[\\/\\-,]\\s*(${UFS})\\b`));
  if (uf) d.uf = uf[1].toUpperCase();

  if (!d.codigo) {
    const todo = semAcento(texto);
    const c = todo.match(/(?:RASTREIO|RASTREAMENTO|AWB|PEDIDO)\D{0,12}([A-Z]{0,3}\d{9,18}[A-Z]{0,2})/)
      || todo.match(/\b([A-Z]{2}\d{9,15}[A-Z]{0,2}|888\d{9,15}|\d{15})\b/);
    if (c) d.codigo = c[1];
  }

  const corrido = formatoCorrido(linhas);
  if (corrido && !corrido.nome) delete corrido.nome;
  if (corrido) {
    const { resto, ...campos } = corrido;
    Object.assign(d, campos);
    // O que vem antes do bairro é o complemento.
    d.complemento = resto.join(', ');
  }

  const chaves = ['nome', 'rua', 'numero', 'bairro', 'cidade', 'uf', 'cep', 'codigo'];
  return { dados: d, achouSecao: achou, faltando: chaves.filter(k => !d[k]) };
}
