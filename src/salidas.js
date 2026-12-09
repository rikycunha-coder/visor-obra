// Salidas de la Fase 3: ficha de acabados (PDF), cantidades (Excel) y acta de visita (PDF).
// jsPDF se carga solo cuando se pide un PDF, para que la app arranque igual de rápido.
import * as XLSX from 'xlsx';
import { superficies, recintoDe, nombreElemento, estadoEn, estadoInfo, APROBADOS, decisionDe, etiquetaCara } from './modelo.js';
import { RAL, RAL_FUENTE } from './ral.js';
import { descargar } from './almacen.js';

const RALM = Object.fromEntries(RAL.map(([c, n, h]) => [c, { nombre: n, hex: h }]));
const n2 = (v) => (v ?? 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fFecha = (f) => (f ? new Date(f.length === 10 ? f + 'T12:00:00' : f).toLocaleDateString('es-ES') : '');
const fHora = (f) => new Date(f).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const limpio = (s) => (s || 'obra').replace(/[^\wáéíóúñü -]+/gi, '').trim().replace(/\s+/g, '_');

export function describirAcabado(a, obra) {
  if (!a) return { texto: 'Sin acabado', ref: '', color: null, unidad: 'm²' };
  if (a.tipo === 'ral') return { texto: `RAL ${a.ral} ${RALM[a.ral]?.nombre || ''}`.trim(), ref: `RAL ${a.ral}`, color: RALM[a.ral]?.hex, unidad: 'm²' };
  const m = obra.materiales.find((x) => x.id === a.id);
  if (!m) return { texto: 'Material borrado', ref: '', color: null, unidad: 'm²' };
  return { texto: m.nombre, ref: [m.fabricante, m.referencia].filter(Boolean).join(' · '), color: m.color, unidad: m.unidad || 'm²', mat: m };
}

// Todas las superficies de la obra con su recinto, acabado, cantidad y aprobación
export function filasObra(obra) {
  const out = [];
  for (const p of obra.plantas) {
    if (!p.escala) continue;
    for (const s of superficies(p)) {
      const ac = describirAcabado(s.acabado, obra);
      const r = recintoDe(p, s.el, s.cara);
      const est = estadoEn(s.el, s.cara, null);
      const dec = decisionDe(obra, s.el.id, s.cara);
      const cant = ac.unidad === 'ml' ? s.ml : ac.unidad === 'ud' ? s.ud : s.m2;
      out.push({
        planta: p.nombre, plantaCota: p.cota, recinto: r ? nombreElemento(r, p) : 'Sin recinto', superficie: s.nombre, el: s.el, cara: s.cara,
        acabado: ac, m2: s.m2 || 0, cantidad: cant || 0, unidad: ac.unidad, estado: est, decision: dec,
        aprobado: (est && APROBADOS.includes(est.estado)) || dec?.resultado === 'aprobado'
      });
    }
  }
  return out.sort((a, b) => a.plantaCota - b.plantaCota || a.recinto.localeCompare(b.recinto, 'es') || a.superficie.localeCompare(b.superficie, 'es'));
}

async function nuevoPdf() {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  return { doc, autoTable };
}
function cabecera(doc, titulo, obra, sub) {
  doc.setFillColor(17, 17, 17); doc.rect(0, 0, 297, 20, 'F');
  doc.setFillColor(255, 196, 0); doc.rect(0, 20, 297, 1.6, 'F');
  doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(titulo, 12, 13);
  doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.text(`${obra.nombre}${sub ? ' · ' + sub : ''}`, 285, 13, { align: 'right' });
  doc.setTextColor(17);
}
function pies(doc) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90);
    doc.text('El color en pantalla y en papel es orientativo: manda la muestra física. ' + RAL_FUENTE, 12, 203, { maxWidth: 240 });
    doc.text(`Página ${i} de ${n}`, 285, 203, { align: 'right' });
  }
}
const hexRGB = (h) => { const v = parseInt((h || '#ffffff').slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };

// ---------- Ficha de acabados por recinto ----------
export async function fichaPDF(obra, soloAprobados = true) {
  const { doc, autoTable } = await nuevoPdf();
  const filas = filasObra(obra).filter((f) => f.acabado.color !== null && (!soloAprobados || f.aprobado));
  cabecera(doc, soloAprobados ? 'Ficha de acabados aprobados' : 'Ficha de acabados propuestos', obra, `emitida el ${fFecha(new Date().toISOString())}`);
  if (!filas.length) {
    doc.setFontSize(12); doc.text(soloAprobados ? 'Todavía no hay superficies aprobadas.' : 'Todavía no hay superficies con acabado.', 12, 34);
  }
  // resumen por acabado
  const res = new Map();
  for (const f of filas) { const k = f.acabado.texto; const v = res.get(k) || { ...f.acabado, cant: 0, n: 0 }; v.cant += f.cantidad; v.n++; res.set(k, v); }
  let y = 28;
  if (res.size) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Resumen por acabado', 12, y); y += 2;
    autoTable(doc, {
      startY: y, margin: { left: 12, right: 12 }, styles: { fontSize: 9, cellPadding: 1.6 }, headStyles: { fillColor: [17, 17, 17] },
      head: [['', 'Acabado', 'Referencia / RAL', 'Superficies', 'Cantidad']],
      body: [...res.values()].map((v) => ['', v.texto, v.ref, String(v.n), `${n2(v.cant)} ${v.unidad}`]),
      columnStyles: { 0: { cellWidth: 9 }, 3: { halign: 'right' }, 4: { halign: 'right' } },
      didDrawCell: (d) => { if (d.section === 'body' && d.column.index === 0) { const v = [...res.values()][d.row.index]; doc.setFillColor(...hexRGB(v.color)); doc.rect(d.cell.x + 1.5, d.cell.y + 1, 6, d.cell.height - 2, 'FD'); } }
    });
    y = doc.lastAutoTable.finalY + 8;
  }
  // detalle por planta y recinto
  let grupo = null;
  const cuerpo = [];
  for (const f of filas) {
    const g = `${f.planta} · ${f.recinto}`;
    if (g !== grupo) { cuerpo.push([{ content: g, colSpan: 6, styles: { fillColor: [255, 196, 0], fontStyle: 'bold' } }]); grupo = g; }
    const ap = f.decision?.resultado === 'aprobado' ? `Aprobado ${fFecha(f.decision.cuando)}${f.decision.quien ? ' · ' + f.decision.quien : ''}`
      : f.estado ? `${estadoInfo(f.estado.estado)?.nombre} ${fFecha(f.estado.fecha)}` : '';
    cuerpo.push({ color: f.acabado.color, celdas: ['', f.superficie, f.acabado.texto, f.acabado.ref, `${n2(f.cantidad)} ${f.unidad}`, ap] });
  }
  if (cuerpo.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Detalle por planta y recinto', 12, y); y += 2;
    autoTable(doc, {
      startY: y, margin: { left: 12, right: 12 }, styles: { fontSize: 8.5, cellPadding: 1.4 }, headStyles: { fillColor: [17, 17, 17] },
      head: [['', 'Superficie', 'Acabado', 'Referencia / RAL', 'Cantidad', 'Aprobación']],
      body: cuerpo.map((c) => (Array.isArray(c) ? c : c.celdas)),
      columnStyles: { 0: { cellWidth: 8 }, 4: { halign: 'right', cellWidth: 26 }, 5: { cellWidth: 62 } },
      didDrawCell: (d) => { const c = cuerpo[d.row.index]; if (d.section === 'body' && d.column.index === 0 && c && !Array.isArray(c)) { doc.setFillColor(...hexRGB(c.color)); doc.rect(d.cell.x + 1.2, d.cell.y + 0.8, 5.5, d.cell.height - 1.6, 'FD'); } }
    });
  }
  pies(doc);
  await descargar(`Ficha_acabados_${limpio(obra.nombre)}_${new Date().toISOString().slice(0, 10)}.pdf`, doc.output('blob'));
  return filas.length;
}

// ---------- Cantidades en Excel ----------
export async function cantidadesExcel(obra) {
  const filas = filasObra(obra);
  const porMat = new Map();
  for (const f of filas) {
    if (f.acabado.color === null) continue;
    const k = f.acabado.texto;
    const v = porMat.get(k) || { a: f.acabado, cant: 0, m2: 0, n: 0 };
    v.cant += f.cantidad; v.m2 += f.m2; v.n++; porMat.set(k, v);
  }
  const hoja1 = [['Acabado', 'Tipo', 'Referencia / RAL', 'Partida del presupuesto', 'Unidad', 'Cantidad en maqueta', 'Cantidad en presupuesto', 'Diferencia %', 'Nº superficies']];
  for (const v of [...porMat.values()].sort((a, b) => a.a.texto.localeCompare(b.a.texto, 'es'))) {
    const m = v.a.mat;
    const pres = m?.cantidadPresupuesto ?? null;
    hoja1.push([v.a.texto, m ? m.tipo : 'Color RAL', v.a.ref, m?.partida || '', v.a.unidad, +v.cant.toFixed(2), pres, pres ? +(((v.cant - pres) / pres) * 100).toFixed(1) : null, v.n]);
  }
  const hoja2 = [['Planta', 'Recinto', 'Superficie', 'Acabado', 'Referencia / RAL', 'm²', 'Cantidad', 'Unidad', 'Estado', 'Fecha estado', 'Decisión D.F.', 'Quién', 'Fecha decisión']];
  for (const f of filas) hoja2.push([f.planta, f.recinto, f.superficie, f.acabado.texto, f.acabado.ref, +f.m2.toFixed(2), +f.cantidad.toFixed(2), f.unidad,
    f.estado ? estadoInfo(f.estado.estado)?.nombre : '', f.estado ? fFecha(f.estado.fecha) : '', f.decision ? (f.decision.resultado === 'aprobado' ? 'Aprobado' : 'A cambiar') : '', f.decision?.quien || '', f.decision ? fFecha(f.decision.cuando) : '']);
  const hoja3 = [['Visita', 'Hora', 'Planta', 'Superficie', 'Acabado', 'Decisión', 'Nota', 'Quién']];
  for (const v of obra.visitas || []) for (const d of v.decisiones) hoja3.push([fFecha(v.fecha), fHora(d.cuando), d.planta, d.superficie, d.acabadoTexto, d.resultado === 'aprobado' ? 'Aprobado' : 'A cambiar', d.nota, d.quien]);
  const wb = XLSX.utils.book_new();
  const hoja = (aoa, anchos) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = anchos.map((w) => ({ wch: w })); return ws; };
  XLSX.utils.book_append_sheet(wb, hoja(hoja1, [34, 18, 24, 40, 8, 14, 14, 12, 12]), 'Cantidades por material');
  XLSX.utils.book_append_sheet(wb, hoja(hoja2, [14, 18, 32, 30, 20, 9, 10, 8, 16, 12, 13, 18, 13]), 'Superficies');
  XLSX.utils.book_append_sheet(wb, hoja(hoja3, [11, 7, 14, 30, 30, 11, 36, 18]), 'Decisiones D.F.');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  await descargar(`Cantidades_${limpio(obra.nombre)}_${new Date().toISOString().slice(0, 10)}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  return hoja1.length - 1;
}

// ---------- Acta de visita ----------
export async function actaPDF(obra, visita) {
  const { doc, autoTable } = await nuevoPdf();
  cabecera(doc, 'Acta de visita de obra', obra, fFecha(visita.fecha));
  doc.setFontSize(10.5); doc.setFont('helvetica', 'bold'); doc.text('Asistentes:', 12, 30);
  doc.setFont('helvetica', 'normal'); doc.text(visita.asistentes.join(', ') || '—', 36, 30, { maxWidth: 245 });
  const ap = visita.decisiones.filter((d) => d.resultado === 'aprobado').length;
  doc.text(`Decisiones: ${visita.decisiones.length} (${ap} aprobadas, ${visita.decisiones.length - ap} a cambiar)`, 12, 37);
  autoTable(doc, {
    startY: 42, margin: { left: 12, right: 12 }, styles: { fontSize: 9, cellPadding: 1.6 }, headStyles: { fillColor: [17, 17, 17] },
    head: [['Hora', 'Planta', 'Superficie', 'Acabado', 'Decisión', 'Nota', 'Quién']],
    body: visita.decisiones.map((d) => [fHora(d.cuando), d.planta, d.superficie, d.acabadoTexto, d.resultado === 'aprobado' ? 'APROBADO' : 'A CAMBIAR', d.nota || '', d.quien || '']),
    columnStyles: { 0: { cellWidth: 14 }, 4: { cellWidth: 24, fontStyle: 'bold' }, 5: { cellWidth: 70 } },
    didParseCell: (d) => { if (d.section === 'body' && d.column.index === 4) d.cell.styles.textColor = d.cell.raw === 'APROBADO' ? [10, 125, 50] : [179, 38, 30]; }
  });
  // capturas, dos por página
  const caps = visita.capturas || [];
  for (let i = 0; i < caps.length; i++) {
    if (i % 2 === 0) { doc.addPage(); cabecera(doc, 'Acta de visita · capturas', obra, fFecha(visita.fecha)); }
    const c = caps[i], x = i % 2 === 0 ? 12 : 152, w = 133;
    const h = Math.min(150, (w * (c.h || 3)) / (c.w || 4));
    doc.addImage(c.src, 'JPEG', x, 30, w, h);
    doc.setFontSize(9.5); doc.text(`${fHora(c.cuando)}${c.nota ? ' · ' + c.nota : ''}`, x, 30 + h + 6, { maxWidth: w });
  }
  pies(doc);
  await descargar(`Acta_visita_${limpio(obra.nombre)}_${visita.fecha}.pdf`, doc.output('blob'));
}

export { etiquetaCara };
