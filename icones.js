// Ícones em SVG (desenhados no próprio app).
const D = {
  inicio: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  pacote: 'M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8',
  camera: 'M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
  mapa: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  ajustes: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  rota: 'M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM8 17h7a3 3 0 000-6H9a3 3 0 010-6h7',
  navegar: 'M21 3L3 10.5l7.5 3L13.500 21z',
  caminhao: 'M2 6h12v10H2zM14 10h4l4 4v2h-8M6 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
  grafico: 'M4 20V10M10 20V4M16 20v-7M22 20H2'
};
export const ico = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${D[n]}"/></svg>`;
