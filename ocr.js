// OCR no próprio celular (Tesseract.js). A foto não é enviada nem guardada.
const URL_TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let trabalhador, aoProgredir = () => {};

function carregarScript(src) {
  return new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.crossOrigin = 'anonymous'; s.src = src; s.onload = ok;
    s.onerror = () => { s.remove(); erro(new Error('Não foi possível baixar o leitor. Conecte à internet na primeira leitura.')); };
    document.head.append(s);
  });
}

async function motor() {
  if (!window.Tesseract) await carregarScript(URL_TESSERACT);
  trabalhador ||= Tesseract.createWorker('por', 1, {
    logger: m => m.status === 'recognizing text' && aoProgredir(m.progress)
  }).catch(e => { trabalhador = null; throw e; });
  return trabalhador;
}

// Acha a área branca da etiqueta para ignorar o plástico em volta.
function acharEtiqueta(img) {
  const e = 400 / Math.max(img.width, img.height);
  const w = Math.round(img.width * e), h = Math.round(img.height * e);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const p = g.getImageData(0, 0, w, h).data, linhas = new Array(h).fill(0), colunas = new Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (.299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2] > 130) { linhas[y]++; colunas[x]++; }
  }
  const ys = linhas.flatMap((n, i) => n > w * .3 ? [i] : []), xs = colunas.flatMap((n, i) => n > h * .25 ? [i] : []);
  const tudo = [0, 0, img.width, img.height];
  if (!ys.length || !xs.length) return tudo;
  const corte = [xs[0] / e, ys[0] / e, (xs.at(-1) - xs[0]) / e, (ys.at(-1) - ys[0]) / e];
  return corte[2] * corte[3] > img.width * img.height * .15 ? corte : tudo;
}

// Recorta, redimensiona, gira, converte para cinza e aumenta o contraste.
export async function preparar(arquivo, giro = 0, contraste = true, recortar = true) {
  const img = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const [cx, cy, cw, ch] = recortar ? acharEtiqueta(img) : [0, 0, img.width, img.height];
  const escala = Math.min(3, 1800 / Math.max(cw, ch));
  const w = Math.round(cw * escala), h = Math.round(ch * escala);
  const c = document.createElement('canvas');
  c.width = giro % 180 ? h : w; c.height = giro % 180 ? w : h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.translate(c.width / 2, c.height / 2); g.rotate(giro * Math.PI / 180);
  g.drawImage(img, cx, cy, cw, ch, -w / 2, -h / 2, w, h);
  if (contraste) {
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data, hist = new Array(256).fill(0);
    for (let i = 0; i < p.length; i += 4) {
      p[i] = Math.round(.299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2]); hist[p[i]]++;
    }
    const corte = p.length / 4 * .005;
    let min = 0, max = 255, s = 0;
    while (min < 254 && (s += hist[min]) < corte) min++;
    s = 0;
    while (max > min + 1 && (s += hist[max]) < corte) max--;
    for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = (p[i] - min) * 255 / (max - min);
    g.putImageData(d, 0, 0);
  }
  return c;
}

export async function lerCodigoBarras(arquivo) {
  if (!('BarcodeDetector' in window)) return '';
  try {
    const achados = await new BarcodeDetector().detect(await createImageBitmap(arquivo));
    const validos = achados.map(a => a.rawValue.trim().toUpperCase()).filter(v => /^[A-Z]{0,3}\d{9,18}[A-Z]{0,2}$/.test(v));
    return validos[0] || '';
  } catch { return ''; }
}

export async function reconhecer(canvas, progresso) {
  aoProgredir = progresso;
  const t = await motor();
  // Modo 4 (coluna de texto): o que leu melhor a etiqueta J&T nos testes.
  await t.setParameters({ tessedit_pageseg_mode: '4' });
  const { data } = await t.recognize(canvas, { rotateAuto: true });
  return { texto: data.text, confianca: Math.round(data.confidence) };
}
