// Equipos: cada coordinador genera, mueve y sube a GIRHA solo a su gente.
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, catalogos, semana, diasCon, enTienda } = require('./ayuda.js');

const K = catalogos();
const BEREL = C.EQUIPO_BEREL, MINA = C.EQUIPO_MINA;
const nombres = (s) => [...s].map((id) => K.porId.get(id).nombre).sort();

test('equipos: por área, con la columna equipo de la Plantilla mandando', () => {
  assert.deepEqual(K.equipos.slice().sort(), [BEREL, MINA].sort());
  const b = C.idsEquipo(K, BEREL);
  assert.ok(b.has('7005') && b.has('7006') && b.has('9101')); // Centro de Color y Berel por área
  assert.ok(b.has('7012') && b.has('7013') && b.has('7014')); // comodines por la columna equipo
  assert.ok(!b.has('7011')); // el coordinador va con la gerencia
  assert.ok(C.idsEquipo(K, MINA).has('7011'));
  assert.equal(C.idsEquipo(K, 'Todos').size, K.personas.filter((p) => p.activo).length);
  const tb = [...C.tiendasEquipo(K, BEREL)].map((t) => K.tiendas.get(t).nombre).sort();
  assert.ok(tb.includes('Centro de Color') && tb.includes('Zinacantepec') && !tb.includes('Ferre Mina'));
  assert.deepEqual([...C.tiendasEquipo(K, MINA)].map((t) => K.tiendas.get(t).nombre), ['Ferre Mina']);
  void nombres;
});

test('generar solo un equipo respeta tal cual las filas del otro', () => {
  const todo = semana(K);
  const idsMina = C.idsEquipo(K, MINA);
  const fijas = todo.filas.filter((r) => idsMina.has(r.nomina));
  const s = semana(K, { fijas });
  const clave = (r) => [r.nomina, r.fecha, r.tipo, r.clave, r.sucursal].join('|');
  // Las filas de Ferre Mina salen idénticas.
  assert.deepEqual(s.filas.filter((r) => idsMina.has(r.nomina)).map(clave).sort(), fijas.map(clave).sort());
  // Y las de Berel cumplen lo suyo.
  const v = C.validarSemana(K, s, { equipo: BEREL });
  v.criterios.filter((c) => c.n !== 1).forEach((c) => assert.deepEqual(c.detalles.map((d) => d.texto), [], 'criterio ' + c.n));
});

test('si el otro equipo todavía no guarda, igual se planea completo (solo se guarda lo propio)', () => {
  const s = semana(K, { fijas: [] });
  assert.equal(s.filas.length, K.personas.filter((p) => p.activo).length * 7);
});

test('combinar: al guardar, lo propio sale de mi semana y lo ajeno de lo último guardado', () => {
  const mia = semana(K);
  const otra = semana(K, { inicio: '2026-11-26' }); // otra semana cualquiera, para distinguir
  const idsB = C.idsEquipo(K, BEREL);
  const remotas = otra.filas.map((r) => Object.assign({}, r, { fecha: r.fecha.replace('2026-11-2', '2026-11-1').replace('2026-12-0', '2026-11-2'), marca: 'remota' }));
  const out = C.combinarSemana(mia, remotas, idsB);
  assert.ok(out.filter((r) => idsB.has(r.nomina)).every((r) => !r.marca));
  assert.ok(out.filter((r) => !idsB.has(r.nomina)).every((r) => r.marca === 'remota'));
});

test('validar por equipo: lo del otro equipo no aparece en mis errores', () => {
  const s = semana(K);
  // Se descuadra a alguien de Ferre Mina.
  const i = diasCon(s, '9004', (r) => r.tipo === 'TRABAJA' && r.clave === '08:00-17:00')[0];
  C.cambiarCelda(s, '9004', i, { clave: '08:00-19:00' });
  assert.equal(C.validarSemana(K, s, { equipo: BEREL }).criterios[6].detalles.length, 0);
  assert.equal(C.validarSemana(K, s, { equipo: MINA }).criterios[6].detalles.length, 1);
  // Una tienda de Berel sin abrir solo le sale al equipo de Berel.
  const j = diasCon(s, '7007', (r) => r.tipo === 'TRABAJA')[0];
  enTienda(K, s, 'Tepeji', j).forEach((r) => C.cambiarCelda(s, r.nomina, j, { tipo: 'D' }));
  assert.ok(C.validarSemana(K, s, { equipo: BEREL }).criterios[0].detalles.some((d) => d.tienda === 'Tepeji'));
  assert.ok(!C.validarSemana(K, s, { equipo: MINA }).criterios[0].detalles.some((d) => d.tienda === 'Tepeji'));
});

test('carga masiva por equipo: solo su gente, siete filas cada quien', () => {
  const s = semana(K);
  const idsB = C.idsEquipo(K, BEREL);
  const g = C.filasGirha(K, s, { solo: [...idsB] });
  const ns = new Set(g.filas.slice(1).map((f) => String(f[1])));
  assert.deepEqual([...ns].sort(), [...idsB].filter((id) => /^\d+$/.test(id)).sort());
  assert.deepEqual(C.revisarBloques(g.filas), []);
});

test('estado por equipo: cada quien autoriza lo suyo y la semana queda en el más atrasado', () => {
  const s = semana(K);
  assert.equal(C.estadoGeneral(K, s), 'borrador');
  C.ponerEstado(K, s, BEREL, 'autorizado');
  assert.equal(C.estadoDeEquipo(s, BEREL), 'autorizado');
  assert.equal(C.estadoDeEquipo(s, MINA), 'borrador');
  assert.equal(s.estado, 'borrador');
  C.ponerEstado(K, s, MINA, 'cargado');
  assert.equal(s.estado, 'autorizado');
  C.ponerEstado(K, s, 'Todos', 'cargado');
  assert.equal(s.estado, 'cargado');
  // Se guarda en la hoja Semanas y se vuelve a leer.
  const meta = { id_semana: s.id, estado: s.estado, estados: JSON.stringify(s.estados) };
  const s2 = C.semanaDesdeDias(C.diasDesdeSemana(s), [meta], s.id);
  assert.equal(C.estadoDeEquipo(s2, BEREL), 'cargado');
});

test('vacaciones de la app de vacaciones: solo aprobadas, fechas seguidas en un rango, se quita lo cancelado', () => {
  const tit = ['Folio', 'Fecha de solicitud', 'Nómina', 'Nombre', 'Sucursal', 'Fechas pedidas', 'Fechas aprobadas', 'Días aprobados', 'Estatus'];
  const aoa = [tit,
    ['VAC-0001', '18/11/2026', '9001', 'X', '', '2026-12-10, 2026-12-11', '2026-12-10, 2026-12-11, 2026-12-14', '3', 'Aprobada'],
    ['VAC-0002', '18/11/2026', '9002', 'Y', '', '2026-12-12', '', '', 'Pendiente supervisor'],
    ['VAC-0003', '18/11/2026', '9003', 'Z', '', '2026-12-12', '2026-12-12', '1', 'Rechazada'],
    ['VAC-0004', '18/11/2026', '9004', 'W', '', '2026-12-13, 2026-12-15', '2026-12-13', '1', 'Aprobada parcial']];
  const n = C.vacacionesANovedades(aoa);
  assert.deepEqual(n.map((x) => [x.nomina, x.desde, x.hasta]), [['9001', '2026-12-10', '2026-12-11'], ['9001', '2026-12-14', '2026-12-14'], ['9004', '2026-12-13', '2026-12-13']]);
  assert.match(n[2].nota, /VAC-0004 \(aprobada en parte\)/);
  // Se meten a Novedades sin tocar lo capturado a mano (festivos).
  const hoja = [{ nomina: '', tipo: 'festivo', desde: '2026-12-25', hasta: '', nota: 'Navidad' }];
  const r1 = C.sincronizarVacaciones(hoja, n);
  assert.equal(r1.cambio, true);
  assert.equal(r1.novedades.length, 4);
  assert.equal(C.sincronizarVacaciones(r1.novedades, n).cambio, false); // sin cambios no se reescribe
  // Si se cancela una, desaparece.
  const r2 = C.sincronizarVacaciones(r1.novedades, n.slice(0, 2));
  assert.equal(r2.cambio, true);
  assert.equal(r2.novedades.filter((x) => x.nomina === '9004').length, 0);
  // El generador las usa: Vendedor 01 sale de vacaciones el jueves y viernes.
  const s = semana(K, { inicio: '2026-12-10', novedades: r1.novedades });
  assert.equal(C.celda(s, '9001', 0).tipo, 'VAC');
  assert.equal(C.celda(s, '9001', 1).tipo, 'VAC');
});
