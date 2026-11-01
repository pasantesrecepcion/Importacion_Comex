'use strict';
/* =====================================================================
   PORTAL COMEX 2.0 · Farmacorp CEDIS
   Una sola pantalla: filtros + indicadores + tablero + tabla + panel.
   ===================================================================== */

// ============ CONFIGURACIÓN (proyecto Supabase: agenda_b100) ============
// Supabase > botón "Connect" (arriba) o Project Settings > API
const SUPABASE_URL = "https://kdclsbscslklcypclohj.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-jYliISAOxmckNHeoXMkpQ_7DIP0vp0";

const TABLE = "embarques";
const HIST_TABLE = "embarques_historial";

// ============ CATÁLOGOS (se mantienen igual que en el portal 1.0) ============
const ETAPAS = [
  { key: 'origen',   valor: 'En Origen',   label: 'Origen',      icon: '🚢' },
  { key: 'transito', valor: 'En Tránsito', label: 'En tránsito', icon: '🚚' },
  { key: 'puerto',   valor: 'En Puerto',   label: 'En puerto',   icon: '⚓' },
  { key: 'frontera', valor: 'En Frontera', label: 'En frontera', icon: '🚧' },
  { key: 'aduana',   valor: 'En Aduana',   label: 'Aduana',      icon: '🏛️' },
  { key: 'cedis',    valor: 'En CEDIS',    label: 'En CEDIS',    icon: '🏢' }
];
const CANALES = ['Pendiente', 'Verde', 'Amarillo', 'Rojo'];
const ESTADOS_RECEPCION = ['En Espera', 'Parcial', 'Recibido', 'Recibido con Novedad', 'Finalizado'];
const CEDIS_OPCIONES = ['CEDIS Santa Cruz', 'CEDIS La Paz', 'CEDIS Cochabamba', 'Otro'];
const TIPOS_CONTENEDOR = [
  { grupo: 'Carga consolidada', opciones: ['LCL', 'CONTENEDOR 40 COMPARTIDO'] },
  { grupo: 'Unidades únicas', opciones: ['CONTENEDOR 20', 'CONTENEDOR DE 20', 'CONTENEDOR 40', '1X20', '1X40', 'FCL'] },
  { grupo: 'Flotas / múltiples unidades', opciones: ['2X40', '3X40', '5X40', '6X40'] }
];

const ETIQUETAS = {
  creado: 'Registro',
  id_registro: 'ID',
  num_factura: 'N° factura / carpeta',
  proveedor: 'Proveedor',
  descripcion_mercaderia: 'Descripción mercadería',
  tipo_container: 'Tipo de contenedor / transporte',
  cant_camiones: 'Camiones / contenedores',
  camiones_recibidos: 'Camiones recibidos',
  cant_pallets_est: 'Pallets estimados',
  cant_cajas_est: 'Cajas / bultos estimados',
  cubicaje_m3: 'Cubicaje (m³)',
  fecha_estimada_llegada: 'Fecha estimada de llegada (ETA)',
  cedis_destino: 'CEDIS destino',
  estado_transito: 'Estado de tránsito',
  canal_aduana: 'Canal de aduana',
  fecha_real_llegada: 'Fecha real de llegada',
  fecha_entrega_oc: 'Fecha de entrega a la OC',
  orden_compra: 'N° orden de compra',
  estado_recepcion: 'Estado de recepción',
  pallets_recibidos: 'Pallets recibidos',
  cajas_recibidas: 'Cajas recibidas',
  sku_recibidos: 'SKUs recibidos',
  archivado: 'Archivado',
  dias_almacenaje: 'Días almacén',
  desviacion_eta_dias: 'Desviación ETA (días)',
  diferencia_pallets: 'Diferencia pallets'
};

// Campos del panel. "req" = obligatorio. "auto" = se calcula solo.
const CAMPOS_COMEX = [
  { k: 'num_factura', t: 'text', req: true },
  { k: 'proveedor', t: 'text', req: true },
  { k: 'descripcion_mercaderia', t: 'text', full: true },
  { k: 'tipo_container', t: 'tipo' },
  { k: 'cant_camiones', t: 'number', auto: true, help: 'Se calcula según el tipo de contenedor.' },
  { k: 'cant_pallets_est', t: 'number' },
  { k: 'cant_cajas_est', t: 'number' },
  { k: 'cubicaje_m3', t: 'number', step: '0.01' },
  { k: 'fecha_estimada_llegada', t: 'date', req: true },
  { k: 'cedis_destino', t: 'select', opts: CEDIS_OPCIONES },
  { k: 'estado_transito', t: 'select', opts: ETAPAS.map(e => e.valor) },
  { k: 'canal_aduana', t: 'select', opts: CANALES }
];
const CAMPOS_RECEPCION = [
  { k: 'fecha_real_llegada', t: 'date' },
  { k: 'fecha_entrega_oc', t: 'date' },
  { k: 'orden_compra', t: 'text' },
  { k: 'estado_recepcion', t: 'select', opts: ESTADOS_RECEPCION },
  { k: 'pallets_recibidos', t: 'number' },
  { k: 'cajas_recibidas', t: 'number' },
  { k: 'sku_recibidos', t: 'number' }
];
const TODOS_LOS_CAMPOS = [...CAMPOS_COMEX, ...CAMPOS_RECEPCION];

// ============ CONEXIÓN ============
const configOk = !SUPABASE_URL.includes('TU-PROYECTO') && !SUPABASE_ANON_KEY.includes('TU-ANON-KEY');
const sb = configOk ? supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// ============ ESTADO DE LA PANTALLA ============
let embarques = [];          // todos los registros (incluye archivados)
let panelModo = null;        // 'ver' | 'editar' | 'nuevo'
let panelRegistro = null;    // embarque abierto en el panel

// ============ UTILIDADES ============
const $ = id => document.getElementById(id);

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toNum(v) { return v === '' || v === null || v === undefined ? null : Number(v); }
function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fmtFecha(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
function fmtFechaHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function fmtNum(n, dec = 0) {
  return Number(n || 0).toLocaleString('es-BO', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
function normalizar(t) {
  return String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}
function toast(msg, tipo = 'info') {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'show ' + tipo;
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.remove('show'), 4200);
}

/** Igual que en el portal 1.0: el tipo de contenedor define cuántos camiones son. */
function obtenerCantCamiones(opcionSeleccionada) {
  if (!opcionSeleccionada) return 1;
  const opcion = opcionSeleccionada.toUpperCase().trim();
  const unidadesUnicas = ['LCL', 'LCL (CARGA CONSOLIDADA)', 'CONTENEDOR 40 COMPARTIDO', 'CONTENEDOR 20',
    'CONTENEDOR DE 20', 'CONTENEDOR 40', '1X20', '1X40', 'FCL'];
  if (unidadesUnicas.includes(opcion)) return 1;
  const match = opcion.match(/^(\d+)X/);
  if (match) return parseInt(match[1], 10);
  return 1;
}

function esFinal(f) {
  const e = normalizar(f.estado_recepcion);
  return e.includes('finalizado') || e.includes('recibido con novedad');
}
function etapaDe(f) {
  const e = normalizar(f.estado_transito);
  if (e.includes('frontera')) return 'frontera';
  if (e.includes('puerto')) return 'puerto';
  if (e.includes('aduana')) return 'aduana';
  if (e.includes('transito')) return 'transito';
  if (e.includes('cedis') || e.includes('arribo')) return 'cedis';
  return 'origen';
}
function claseCanal(canal) {
  const c = normalizar(canal);
  if (c.includes('rojo')) return 'canal-rojo';
  if (c.includes('amarillo')) return 'canal-amarillo';
  if (c.includes('verde')) return 'canal-verde';
  return 'canal-pendiente';
}
function esLCL(f) { return normalizar(f.tipo_container).startsWith('lcl'); }

// ============ USUARIO (sin login: solo un nombre para el historial) ============
function getUsuario() {
  try { return localStorage.getItem('comex_usuario') || ''; } catch { return ''; }
}
function setUsuario(n) {
  try { localStorage.setItem('comex_usuario', n); } catch { /* sin almacenamiento */ }
  window._usuario = n;
  $('usuario-nombre').textContent = n || '—';
}
function usuarioActual() { return window._usuario || getUsuario() || null; }

async function pedirNombre(obligatorio) {
  const actual = usuarioActual() || '';
  const res = await confirmar({
    titulo: '¿Quién está usando el portal?',
    html: `<p>Tu nombre queda guardado en el historial de cada cambio que hagas. Solo se pregunta una vez en este equipo.</p>
           <label class="campo full"><span>Nombre</span><input type="text" id="m-nombre" value="${esc(actual)}" placeholder="Ej: Sharon" autocomplete="name"></label>`,
    textoOk: 'Guardar nombre',
    sinCancelar: obligatorio,
    validar: modal => {
      const v = modal.querySelector('#m-nombre').value.trim();
      if (!v) { toast('Escribe tu nombre para continuar.', 'err'); return false; }
      return true;
    }
  });
  if (res) setUsuario(res.querySelector('#m-nombre').value.trim());
}

// ============ MODAL DE CONFIRMACIÓN ============
/** Abre el modal y devuelve el elemento del modal si se confirma, o null si se cancela. */
function confirmar({ titulo, html, textoOk = 'Confirmar', peligro = false, sinCancelar = false, validar = null }) {
  return new Promise(resolve => {
    const overlay = $('modal');
    $('modal-titulo').textContent = titulo;
    $('modal-body').innerHTML = html;
    const ok = $('modal-ok');
    const cancel = $('modal-cancelar');
    ok.textContent = textoOk;
    ok.className = peligro ? 'btn-danger' : 'btn-primary';
    cancel.hidden = sinCancelar;
    overlay.hidden = false;
    const primerInput = overlay.querySelector('.modal-body input, .modal-body select');
    setTimeout(() => (primerInput || ok).focus(), 30);

    const cerrar = valor => {
      overlay.hidden = true;
      ok.onclick = cancel.onclick = overlay.onkeydown = null;
      resolve(valor);
    };
    ok.onclick = () => { if (validar && !validar(overlay)) return; cerrar(overlay); };
    cancel.onclick = () => cerrar(null);
    overlay.onkeydown = e => {
      if (e.key === 'Escape' && !sinCancelar) { e.stopPropagation(); cerrar(null); }
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok.click(); }
    };
  });
}

// ============ CARGA DE DATOS ============
async function cargar() {
  if (!configOk) {
    $('config-banner').hidden = false;
    $('tabla-body').innerHTML = '<tr><td colspan="16" class="empty">Conecta Supabase para ver los embarques.</td></tr>';
    renderTodo();
    return;
  }
  const { data, error } = await sb.from(TABLE).select('*').order('fecha_creacion', { ascending: false });
  if (error) { toast('No se pudieron cargar los embarques: ' + error.message, 'err'); return; }
  embarques = data || [];
  llenarFiltros();
  renderTodo();
}

/** Guarda cambios en un embarque. Devuelve el registro actualizado o null. */
async function actualizarEmbarque(id, cambios) {
  const payload = { ...cambios, editado_por: usuarioActual() };
  const { data, error } = await sb.from(TABLE).update(payload).eq('id', id).select();
  if (error) { toast('No se guardó: ' + error.message, 'err'); return null; }
  if (!data || data.length === 0) {
    toast('No se guardó ningún cambio. Revisa que el script de configuración se haya corrido en Supabase.', 'err');
    return null;
  }
  const i = embarques.findIndex(e => e.id === id);
  if (i >= 0) embarques[i] = data[0];
  llenarFiltros();
  renderTodo();
  return data[0];
}

// ============ FILTROS ============
function llenarFiltros() {
  const activos = embarques.filter(e => !e.archivado);
  const rellenar = (sel, valores) => {
    const anterior = sel.value;
    const unicos = [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    sel.innerHTML = '<option value="">Todos</option>' + unicos.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
    if (unicos.includes(anterior)) sel.value = anterior;
  };
  rellenar($('f-proveedor'), activos.map(e => e.proveedor));
  // Tránsito y recepción: siempre todas las opciones, aunque hoy no haya embarques en ellas
  rellenar($('f-transito'), [...ETAPAS.map(e => e.valor), ...activos.map(e => e.estado_transito)]);
  rellenar($('f-recepcion'), [...ESTADOS_RECEPCION, ...activos.map(e => e.estado_recepcion)]);
}

function filtrados({ archivados = false } = {}) {
  const fProv = $('f-proveedor').value;
  const fCanal = $('f-canal').value;
  const fTrans = $('f-transito').value;
  const fRec = $('f-recepcion').value;
  const fBuscar = normalizar($('f-buscar').value);
  return embarques.filter(f => {
    if (Boolean(f.archivado) !== archivados) return false;
    if (fProv && f.proveedor !== fProv) return false;
    if (fCanal && normalizar(f.canal_aduana || 'Pendiente') !== normalizar(fCanal)) return false;
    if (fTrans && f.estado_transito !== fTrans) return false;
    if (fRec && f.estado_recepcion !== fRec) return false;
    if (fBuscar) {
      // búsqueda parcial: encuentra "S05147988" dentro de "S05147988-2"
      const texto = normalizar([f.num_factura, f.proveedor, f.id_registro, f.orden_compra, f.descripcion_mercaderia].join(' '));
      if (!texto.includes(fBuscar)) return false;
    }
    return true;
  });
}

// ============ RENDER GENERAL ============
function renderTodo() {
  const visibles = filtrados();
  renderKpis(visibles);
  renderTablero(visibles);
  renderTabla();
}

// ============ INDICADORES (separa lo que viene en camino de lo recibido) ============
function renderKpis(filas) {
  const activos = filas.filter(f => !esFinal(f));
  const enCamino = activos.filter(f => etapaDe(f) !== 'cedis');
  const enCedis = activos.filter(f => etapaDe(f) === 'cedis');
  const recibidos = filas.filter(f => f.pallets_recibidos != null || f.cajas_recibidas != null || f.sku_recibidos != null);

  const suma = (arr, k) => arr.reduce((s, f) => s + (Number(f[k]) || 0), 0);
  const camionesPend = enCamino.reduce((s, f) => {
    const total = f.cant_camiones || 1;
    return s + Math.max(total - Math.min(f.camiones_recibidos || 0, total), 0);
  }, 0);
  const conDias = filas.filter(f => f.dias_almacenaje !== null && f.dias_almacenaje !== undefined);
  const promDias = conDias.length ? suma(conDias, 'dias_almacenaje') / conDias.length : 0;

  const kpi = (val, label) => `<div class="kpi"><strong>${val}</strong><span>${label}</span></div>`;

  $('kpis').innerHTML = `
    <div class="kpi-group g-camino">
      <h3>🚚 En camino <small>(estimado)</small></h3>
      <div class="kpi-row">
        ${kpi(enCamino.length, 'embarques')}
        ${kpi(camionesPend, 'camiones')}
        ${kpi(fmtNum(suma(enCamino, 'cant_pallets_est')), 'pallets')}
        ${kpi(fmtNum(suma(enCamino, 'cant_cajas_est')), 'cajas')}
        ${kpi(fmtNum(suma(enCamino, 'cubicaje_m3'), 1), 'm³')}
      </div>
    </div>
    <div class="kpi-group g-cedis">
      <h3>🏢 En CEDIS por cerrar</h3>
      <div class="kpi-row">${kpi(enCedis.length, 'embarques')}</div>
    </div>
    <div class="kpi-group g-recibido">
      <h3>📦 Recibido <small>(real)</small></h3>
      <div class="kpi-row">
        ${kpi(recibidos.length, 'embarques')}
        ${kpi(fmtNum(suma(recibidos, 'pallets_recibidos')), 'pallets')}
        ${kpi(fmtNum(suma(recibidos, 'cajas_recibidas')), 'cajas')}
        ${kpi(fmtNum(suma(recibidos, 'sku_recibidos')), 'SKUs')}
        ${kpi(fmtNum(promDias, 1), 'días prom. almacén')}
      </div>
    </div>`;
}

// ============ TABLERO KANBAN ============
function estadoCedis(f) {
  const e = normalizar(f.estado_recepcion);
  if (e === 'recibido') return { clase: 'st-recibido', texto: 'Recepcionado, falta cerrar' };
  if (e === 'parcial') return { clase: 'st-parcial', texto: 'Recepción parcial' };
  return { clase: 'st-llego', texto: 'Llegó a CEDIS' };
}

function tarjetaHtml(f, camionesTarjeta, totalCamiones, esParcial, enCedis) {
  const urgente = totalCamiones >= 5;
  const flota = totalCamiones > 2 && !urgente;
  const recCam = Number(f.camiones_recibidos || 0);
  const completa = recCam >= totalCamiones;

  const clases = ['card'];
  if (urgente) clases.push('card-urgente');
  if (flota) clases.push('card-flota');
  if (esLCL(f)) clases.push('card-lcl');

  let bloqueCedis = '';
  if (enCedis) {
    const st = estadoCedis(f);
    clases.push(st.clase);
    const yaRecepcionado = st.clase === 'st-recibido';
    bloqueCedis = `
      <div class="card-cedis">
        <span class="card-status">${st.texto}</span>
        <div class="card-btns">
          ${yaRecepcionado ? '' : `<button type="button" class="btn-mini" data-accion="recepcionado" data-id="${f.id}">Marcar recepcionado</button>`}
          <button type="button" class="btn-mini btn-mini-ok" data-accion="finalizar" data-id="${f.id}">✔ Recibir completo</button>
        </div>
      </div>`;
  }

  const camiones = completa ? '' : `<span class="fleet">🚛 ${camionesTarjeta}/${totalCamiones}</span>`;

  return `
    <article class="${clases.join(' ')}" draggable="true" data-id="${f.id}" tabindex="0"
             aria-label="${esc(f.proveedor)}, factura ${esc(f.num_factura)}">
      <div class="card-top">
        <span class="card-imp">${esc(f.id_registro || 'sin ID')}</span>
        ${urgente ? '<span class="tag tag-urgente">🔥 Urgente</span>' : ''}
        ${esLCL(f) ? '<span class="tag tag-lcl">LCL</span>' : ''}
        ${esParcial ? '<span class="tag tag-parcial">Recibido parcial</span>' : ''}
      </div>
      <div class="card-prov">${esc(f.proveedor)}</div>
      <div class="card-line">Fact. ${esc(f.num_factura)}</div>
      <div class="card-line">ETA ${fmtFecha(f.fecha_estimada_llegada)} — ${fmtNum(f.cant_pallets_est)} pallets, ${fmtNum(f.cant_cajas_est)} cajas</div>
      <div class="card-foot">
        <span class="canal ${claseCanal(f.canal_aduana)}">Canal ${esc((f.canal_aduana || 'Pendiente').toLowerCase())}</span>
        ${camiones}
      </div>
      ${bloqueCedis}
    </article>`;
}

function renderTablero(filas) {
  const activos = filas.filter(f => !esFinal(f));
  const columnas = Object.fromEntries(ETAPAS.map(e => [e.key, []]));

  activos.forEach(f => {
    const totalCam = f.cant_camiones || 1;
    const recCam = Math.min(f.camiones_recibidos || 0, totalCam);
    const pendCam = totalCam - recCam;
    const etapa = etapaDe(f);

    if (recCam > 0 && pendCam > 0 && etapa !== 'cedis') {
      // Entrega partida: los camiones pendientes siguen en su etapa y los recibidos se ven en CEDIS
      columnas[etapa].push({ camiones: pendCam, html: tarjetaHtml(f, pendCam, totalCam, false, false) });
      columnas.cedis.push({ camiones: recCam, html: tarjetaHtml(f, recCam, totalCam, true, true) });
    } else {
      const mostrados = etapa === 'cedis' ? (recCam || totalCam) : totalCam;
      columnas[etapa].push({ camiones: totalCam, html: tarjetaHtml(f, mostrados, totalCam, etapa === 'cedis' && recCam > 0 && pendCam > 0, etapa === 'cedis') });
    }
  });

  $('board').innerHTML = ETAPAS.map((e, i) => {
    const tarjetas = columnas[e.key].sort((a, b) => b.camiones - a.camiones);
    const camiones = tarjetas.reduce((s, t) => s + t.camiones, 0);
    return `
      <div class="col" data-etapa="${e.key}">
        <div class="col-head">
          <span class="node" aria-hidden="true">${e.icon}</span>
          <div class="col-title">
            <h3>${e.label}</h3>
            <span>${tarjetas.length} embarque${tarjetas.length === 1 ? '' : 's'}${camiones ? `, ${camiones} camión${camiones === 1 ? '' : 'es'}` : ''}</span>
          </div>
        </div>
        <div class="col-body" data-etapa="${e.key}">
          ${tarjetas.map(t => t.html).join('') || '<div class="col-empty">Sin embarques</div>'}
        </div>
      </div>`;
  }).join('');
}

// Clic, teclado y botones de las tarjetas
$('board').addEventListener('click', e => {
  const btn = e.target.closest('[data-accion]');
  if (btn) {
    e.stopPropagation();
    const f = embarques.find(x => x.id === btn.dataset.id);
    if (!f) return;
    if (btn.dataset.accion === 'finalizar') finalizarRecepcion(f);
    if (btn.dataset.accion === 'recepcionado') marcarRecepcionado(f);
    return;
  }
  const card = e.target.closest('.card');
  if (card) abrirPanel(card.dataset.id);
});
$('board').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('card')) {
    e.preventDefault();
    abrirPanel(e.target.dataset.id);
  }
});

// Arrastrar y soltar
let idArrastrado = null;
$('board').addEventListener('dragstart', e => {
  const card = e.target.closest('.card');
  if (!card) return;
  idArrastrado = card.dataset.id;
  card.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', idArrastrado);
});
$('board').addEventListener('dragend', e => {
  e.target.closest('.card')?.classList.remove('dragging');
  document.querySelectorAll('.col.drop-target').forEach(c => c.classList.remove('drop-target'));
});
$('board').addEventListener('dragover', e => {
  const col = e.target.closest('.col');
  if (!col || !idArrastrado) return;
  e.preventDefault();
  document.querySelectorAll('.col.drop-target').forEach(c => c !== col && c.classList.remove('drop-target'));
  col.classList.add('drop-target');
});
$('board').addEventListener('drop', async e => {
  const col = e.target.closest('.col');
  if (!col) return;
  e.preventDefault();
  col.classList.remove('drop-target');
  const id = e.dataTransfer.getData('text/plain') || idArrastrado;
  idArrastrado = null;
  const f = embarques.find(x => x.id === id);
  if (f) moverEtapa(f, col.dataset.etapa);
});

async function moverEtapa(f, etapaKey) {
  const destino = ETAPAS.find(e => e.key === etapaKey);
  if (!destino || etapaDe(f) === etapaKey) return;
  const origen = ETAPAS.find(e => e.key === etapaDe(f));
  const pideFecha = etapaKey === 'cedis' && !f.fecha_real_llegada;

  const modal = await confirmar({
    titulo: `¿Mover a ${destino.label}?`,
    html: `<p><strong>${esc(f.id_registro)}</strong> — ${esc(f.proveedor)} (fact. ${esc(f.num_factura)})</p>
           <p class="move-line"><span>${origen.icon} ${origen.label}</span> <b>→</b> <span>${destino.icon} ${destino.label}</span></p>
           ${pideFecha ? `<label class="check"><input type="checkbox" id="m-fecha-hoy" checked> Registrar hoy (${fmtFecha(hoyISO())}) como fecha real de llegada</label>` : ''}`,
    textoOk: `Mover a ${destino.label}`
  });
  if (!modal) return;

  const cambios = { estado_transito: destino.valor };
  if (pideFecha && modal.querySelector('#m-fecha-hoy')?.checked) cambios.fecha_real_llegada = hoyISO();
  const ok = await actualizarEmbarque(f.id, cambios);
  if (ok) toast(`${f.proveedor} movido a ${destino.label}.`, 'ok');
}

async function marcarRecepcionado(f) {
  const modal = await confirmar({
    titulo: 'Marcar como recepcionado',
    html: `<p><strong>${esc(f.proveedor)}</strong> (fact. ${esc(f.num_factura)}) ya se descargó y se recepcionó.</p>
           <p class="muted">La tarjeta se pone verde y sigue en CEDIS hasta que la cierres con “Recibir completo”.</p>`,
    textoOk: 'Marcar recepcionado'
  });
  if (!modal) return;
  const ok = await actualizarEmbarque(f.id, { estado_recepcion: 'Recibido' });
  if (ok) toast(`${f.proveedor} marcado como recepcionado.`, 'ok');
}

async function finalizarRecepcion(f) {
  const v = k => esc(f[k] ?? '');
  const modal = await confirmar({
    titulo: 'Recibir completo',
    html: `<p><strong>${esc(f.id_registro)}</strong> — ${esc(f.proveedor)} (fact. ${esc(f.num_factura)})</p>
           <p class="muted">Completa lo que tengas. Al confirmar, el embarque queda <strong>Finalizado</strong> y sale del tablero (sigue en la tabla).</p>
           <div class="grid-2">
             <label class="campo"><span>Fecha real de llegada</span><input type="date" id="m-fecha_real_llegada" value="${v('fecha_real_llegada') || hoyISO()}"></label>
             <label class="campo"><span>Fecha de entrega a la OC</span><input type="date" id="m-fecha_entrega_oc" value="${v('fecha_entrega_oc') || hoyISO()}"></label>
             <label class="campo"><span>N° orden de compra</span><input type="text" id="m-orden_compra" value="${v('orden_compra')}" placeholder="Ej: OC-00602452"></label>
             <label class="campo"><span>SKUs recibidos</span><input type="number" min="0" id="m-sku_recibidos" value="${v('sku_recibidos')}"></label>
             <label class="campo"><span>Pallets recibidos <small>(est. ${fmtNum(f.cant_pallets_est)})</small></span><input type="number" min="0" id="m-pallets_recibidos" value="${v('pallets_recibidos')}"></label>
             <label class="campo"><span>Cajas recibidas <small>(est. ${fmtNum(f.cant_cajas_est)})</small></span><input type="number" min="0" id="m-cajas_recibidas" value="${v('cajas_recibidas')}"></label>
           </div>`,
    textoOk: '✔ Recibir completo'
  });
  if (!modal) return;

  const val = id => modal.querySelector('#m-' + id).value;
  const cambios = {
    estado_transito: 'En CEDIS',
    estado_recepcion: 'Finalizado',
    camiones_recibidos: f.cant_camiones || 1,
    fecha_real_llegada: val('fecha_real_llegada') || null,
    fecha_entrega_oc: val('fecha_entrega_oc') || null,
    orden_compra: val('orden_compra').trim() || null,
    sku_recibidos: toNum(val('sku_recibidos')),
    pallets_recibidos: toNum(val('pallets_recibidos')),
    cajas_recibidas: toNum(val('cajas_recibidas'))
  };
  const ok = await actualizarEmbarque(f.id, soloCambios(f, cambios));
  if (ok) toast(`${f.proveedor}: recepción finalizada.`, 'ok');
}

// ============ TABLA ============
function renderTabla() {
  const verArchivados = $('chk-archivados').checked;
  const filas = filtrados({ archivados: verArchivados });
  $('tabla-titulo').textContent = verArchivados ? `Embarques archivados (${filas.length})` : `Todos los embarques (${filas.length})`;
  const tbody = $('tabla-body');

  if (filas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="16" class="empty">${verArchivados ? 'No hay embarques archivados.' : 'Ningún embarque coincide con los filtros. Prueba con “Limpiar”.'}</td></tr>`;
    return;
  }

  tbody.innerHTML = filas.map(f => `
    <tr data-id="${f.id}" tabindex="0">
      <td><code>${esc(f.id_registro)}</code></td>
      <td><strong>${esc(f.proveedor)}</strong></td>
      <td>${esc(f.num_factura)}</td>
      <td>${esc(f.tipo_container || '—')}</td>
      <td>${fmtFecha(f.fecha_estimada_llegada)}</td>
      <td class="num">${fmtNum(f.cant_pallets_est)} / ${f.pallets_recibidos ?? '—'}</td>
      <td class="num">${fmtNum(f.cant_cajas_est)} / ${f.cajas_recibidas ?? '—'}</td>
      <td class="num">${f.cubicaje_m3 ?? '—'}</td>
      <td>${fmtFecha(f.fecha_real_llegada)}</td>
      <td>${fmtFecha(f.fecha_entrega_oc)}</td>
      <td class="num"><strong>${f.dias_almacenaje ?? '—'}</strong></td>
      <td class="num">${f.sku_recibidos ?? '—'}</td>
      <td><span class="canal ${claseCanal(f.canal_aduana)}">${esc(f.canal_aduana || 'Pendiente')}</span></td>
      <td>${esc(f.estado_transito)}</td>
      <td>${esc(f.estado_recepcion)}</td>
      <td>${verArchivados ? `<button type="button" class="btn-mini" data-restaurar="${f.id}">♻ Restaurar</button>` : ''}</td>
    </tr>`).join('');
}

$('tabla-body').addEventListener('click', e => {
  const r = e.target.closest('[data-restaurar]');
  if (r) { e.stopPropagation(); restaurar(r.dataset.restaurar); return; }
  const tr = e.target.closest('tr[data-id]');
  if (tr) abrirPanel(tr.dataset.id);
});
$('tabla-body').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches('tr[data-id]')) abrirPanel(e.target.dataset.id);
});

// ============ EXPORTAR A EXCEL ============
function descargarExcel() {
  const verArchivados = $('chk-archivados').checked;
  const filas = filtrados({ archivados: verArchivados });
  if (filas.length === 0) { toast('No hay filas para descargar.', 'err'); return; }

  const columnas = ['id_registro', 'proveedor', 'num_factura', 'descripcion_mercaderia', 'tipo_container', 'cant_camiones',
    'camiones_recibidos', 'cant_pallets_est', 'cant_cajas_est', 'cubicaje_m3', 'fecha_estimada_llegada', 'cedis_destino',
    'estado_transito', 'canal_aduana', 'fecha_real_llegada', 'fecha_entrega_oc', 'orden_compra', 'pallets_recibidos',
    'cajas_recibidas', 'sku_recibidos', 'estado_recepcion', 'dias_almacenaje', 'desviacion_eta_dias', 'diferencia_pallets'];
  const datos = filas.map(f => Object.fromEntries(columnas.map(c => [ETIQUETAS[c] || c, f[c] ?? ''])));
  const nombre = `Portal_COMEX_${verArchivados ? 'archivados_' : ''}${hoyISO()}`;

  if (window.XLSX) {
    const hoja = XLSX.utils.json_to_sheet(datos);
    hoja['!cols'] = Object.keys(datos[0]).map(k => ({ wch: Math.max(12, Math.min(40, k.length + 2)) }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Embarques');
    XLSX.writeFile(libro, nombre + '.xlsx');
  } else {
    // Respaldo si no cargó la librería de Excel: CSV que Excel abre igual
    const cab = Object.keys(datos[0]);
    const lineas = [cab, ...datos.map(d => cab.map(c => d[c]))]
      .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'));
    const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }
  toast(`Excel descargado: ${filas.length} embarques.`, 'ok');
}

// ============ PANEL LATERAL ============
function opcionesTipo(valor) {
  const todas = TIPOS_CONTENEDOR.flatMap(g => g.opciones);
  let html = `<option value="">Seleccione una opción…</option>`;
  // Si el valor guardado no está en la lista (ej: "LCL (Carga Consolidada)"), se respeta tal cual
  if (valor && !todas.includes(valor)) html += `<optgroup label="Como fue registrado"><option selected>${esc(valor)}</option></optgroup>`;
  html += TIPOS_CONTENEDOR.map(g => `<optgroup label="${esc(g.grupo)}">${g.opciones.map(o =>
    `<option ${o === valor ? 'selected' : ''}>${esc(o)}</option>`).join('')}</optgroup>`).join('');
  return html;
}

function campoHtml(c, valor, editable) {
  const v = valor ?? '';
  const dis = !editable || c.auto ? 'disabled' : '';
  let control;
  if (c.t === 'tipo') {
    control = `<select id="p-${c.k}" ${dis}>${opcionesTipo(v)}</select>`;
  } else if (c.t === 'select') {
    const opts = [...c.opts];
    if (v && !opts.includes(v)) opts.unshift(v);
    control = `<select id="p-${c.k}" ${dis}>${opts.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  } else {
    const extra = c.t === 'number' ? `min="0" step="${c.step || '1'}"` : '';
    control = `<input type="${c.t}" id="p-${c.k}" value="${esc(v)}" ${extra} ${dis}>`;
  }
  return `<label class="campo ${c.full ? 'full' : ''}" data-k="${c.k}">
            <span>${ETIQUETAS[c.k]}${c.req ? ' <b class="req">*</b>' : ''}</span>${control}
            ${c.help ? `<small>${c.help}</small>` : ''}
          </label>`;
}

function leerCampo(c) {
  const el = $('p-' + c.k);
  if (!el) return undefined;
  if (c.t === 'number') return toNum(el.value);
  const v = el.value.trim();
  return v === '' ? null : v;
}

function normValor(c, v) {
  if (v === null || v === undefined || v === '') return null;
  if (c && c.t === 'number') return Number(v);
  if (c && c.t === 'date') return String(v).slice(0, 10);
  return String(v).trim();
}

/** Devuelve solo los campos que de verdad cambiaron respecto al registro. */
function soloCambios(registro, nuevos) {
  const out = {};
  Object.entries(nuevos).forEach(([k, v]) => {
    const c = TODOS_LOS_CAMPOS.find(x => x.k === k) || { t: typeof v === 'number' ? 'number' : 'text' };
    if (normValor(c, registro[k]) !== normValor(c, v)) out[k] = v;
  });
  return out;
}

function cambiosDelPanel() {
  const nuevos = {};
  TODOS_LOS_CAMPOS.forEach(c => { const v = leerCampo(c); if (v !== undefined) nuevos[c.k] = v; });
  const out = soloCambios(panelRegistro, nuevos);
  const entrega = toNum($('p-camiones-entrega')?.value);
  if (entrega && entrega > 0) {
    const total = (out.cant_camiones ?? panelRegistro.cant_camiones) || 1;
    out.camiones_recibidos = Math.min((panelRegistro.camiones_recibidos || 0) + entrega, total);
  }
  return out;
}

/** Marca en color los campos modificados y actualiza el botón Guardar. */
function marcarCambios() {
  if (panelModo !== 'editar') return;
  const cambios = cambiosDelPanel();
  document.querySelectorAll('#panel-body .campo[data-k]').forEach(l => l.classList.toggle('cambiado', l.dataset.k in cambios));
  $('p-camiones-wrap')?.classList.toggle('cambiado', 'camiones_recibidos' in cambios);
  const n = Object.keys(cambios).length;
  const btn = $('btn-guardar-panel');
  if (btn) {
    btn.disabled = n === 0;
    btn.textContent = n === 0 ? 'Sin cambios' : `Guardar ${n} cambio${n === 1 ? '' : 's'}`;
  }
}

function chip(texto, clase = '') { return `<span class="chip ${clase}">${esc(texto)}</span>`; }

function abrirPanel(id, modo = 'ver') {
  const f = embarques.find(x => x.id === id);
  if (!f) return;
  panelRegistro = f;
  panelModo = modo;
  renderPanel();
  mostrarPanel(true);
}

function abrirNuevo() {
  if (!configOk) { toast('Primero conecta Supabase en script.js.', 'err'); return; }
  panelRegistro = { cedis_destino: 'CEDIS Santa Cruz', estado_transito: 'En Origen', canal_aduana: 'Pendiente',
    cant_pallets_est: 0, cant_cajas_est: 0, cubicaje_m3: 0, cant_camiones: 1 };
  panelModo = 'nuevo';
  renderPanel();
  mostrarPanel(true);
}

function mostrarPanel(abrir) {
  $('panel').classList.toggle('open', abrir);
  $('panel').setAttribute('aria-hidden', String(!abrir));
  $('panel-overlay').hidden = !abrir;
  if (abrir) setTimeout(() => $('panel').querySelector('input:not([disabled]), button')?.focus(), 60);
}

async function cerrarPanel() {
  if (panelModo === 'editar' && Object.keys(cambiosDelPanel()).length > 0) {
    const ok = await confirmar({ titulo: '¿Salir sin guardar?', html: '<p>Tienes cambios sin guardar en este embarque.</p>', textoOk: 'Salir sin guardar', peligro: true });
    if (!ok) return;
  }
  mostrarPanel(false);
  panelModo = null;
  panelRegistro = null;
}

function renderPanel() {
  const f = panelRegistro;
  const nuevo = panelModo === 'nuevo';
  const editable = panelModo !== 'ver';

  $('panel-kicker').textContent = nuevo ? 'Registro COMEX' : (f.id_registro || 'Sin ID');
  $('panel-titulo').textContent = nuevo ? 'Nuevo embarque' : f.proveedor;
  $('panel-chips').innerHTML = nuevo ? '' : [
    chip(f.estado_transito || '—', 'chip-etapa'),
    chip('Canal ' + (f.canal_aduana || 'Pendiente').toLowerCase(), claseCanal(f.canal_aduana)),
    chip(f.estado_recepcion || '—', 'chip-rec'),
    f.archivado ? chip('Archivado', 'chip-arch') : ''
  ].join('');

  let html = '';
  if (panelModo === 'editar') {
    html += `<p class="edit-hint">Los campos que cambies se marcan en naranja. Nada se guarda hasta que presiones Guardar.</p>`;
  }

  html += `<section class="p-sec"><h4>Datos COMEX</h4><div class="grid-2">
             ${CAMPOS_COMEX.map(c => campoHtml(c, f[c.k], editable)).join('')}
           </div></section>`;

  if (!nuevo) {
    const total = f.cant_camiones || 1;
    const rec = f.camiones_recibidos || 0;
    html += `<section class="p-sec"><h4>Recepción en CEDIS</h4><div class="grid-2">
               ${CAMPOS_RECEPCION.map(c => campoHtml(c, f[c.k], editable)).join('')}
               <label class="campo full" id="p-camiones-wrap">
                 <span>🚛 Camiones recibidos en ESTA entrega</span>
                 <input type="number" id="p-camiones-entrega" min="0" value="0" ${editable ? '' : 'disabled'}>
                 <small>Ya recibidos: <strong>${rec} de ${total}</strong>. Lo que escribas se suma al acumulado.</small>
               </label>
             </div></section>
             <section class="p-sec"><h4>Calculado automáticamente</h4>
               <div class="calc">
                 <div><strong>${f.dias_almacenaje ?? '—'}</strong><span>días almacén</span></div>
                 <div><strong>${f.desviacion_eta_dias ?? '—'}</strong><span>días de desviación ETA</span></div>
                 <div><strong>${f.diferencia_pallets ?? '—'}</strong><span>diferencia de pallets</span></div>
               </div>
               <p class="muted small">Registrado ${fmtFechaHora(f.fecha_creacion)}. Última actualización ${fmtFechaHora(f.fecha_ultima_act)}.</p>
             </section>
             <section class="p-sec"><h4>Historial de cambios</h4><ol class="hist" id="p-historial"><li class="muted">Cargando…</li></ol></section>`;
  }
  $('panel-body').innerHTML = html;
  $('panel-body').scrollTop = 0;

  // pie del panel
  let pie;
  if (nuevo) {
    pie = `<button type="button" class="btn-ghost" data-p="cancelar">Cancelar</button>
           <button type="button" class="btn-primary" id="btn-guardar-panel" data-p="crear">Guardar embarque</button>`;
  } else if (panelModo === 'editar') {
    pie = `<button type="button" class="btn-ghost" data-p="cancelar-edicion">Cancelar</button>
           <button type="button" class="btn-primary" id="btn-guardar-panel" data-p="guardar" disabled>Sin cambios</button>`;
  } else {
    pie = (f.archivado
      ? `<button type="button" class="btn-ghost" data-p="restaurar">♻ Restaurar</button>`
      : `<button type="button" class="btn-ghost btn-ghost-danger" data-p="archivar">🗄 Archivar</button>`) +
      `<button type="button" class="btn-primary" data-p="editar">✏️ Editar</button>`;
  }
  $('panel-footer').innerHTML = pie;

  // al cambiar el tipo de contenedor se recalculan los camiones
  $('p-tipo_container')?.addEventListener('change', e => {
    $('p-cant_camiones').value = obtenerCantCamiones(e.target.value);
    marcarCambios();
  });
  if (!nuevo) cargarHistorial(f.id);
}

$('panel-body').addEventListener('input', marcarCambios);
$('panel-body').addEventListener('change', marcarCambios);

$('panel-footer').addEventListener('click', async e => {
  const accion = e.target.closest('[data-p]')?.dataset.p;
  if (!accion) return;
  if (accion === 'editar') { panelModo = 'editar'; renderPanel(); marcarCambios(); }
  if (accion === 'cancelar-edicion') { panelModo = 'ver'; renderPanel(); }
  if (accion === 'cancelar') cerrarPanel();
  if (accion === 'guardar') guardarPanel();
  if (accion === 'crear') crearEmbarque();
  if (accion === 'archivar') archivar(panelRegistro.id);
  if (accion === 'restaurar') restaurar(panelRegistro.id);
});

async function guardarPanel() {
  const cambios = cambiosDelPanel();
  const n = Object.keys(cambios).length;
  if (n === 0) { toast('No hay cambios para guardar.'); return; }
  for (const c of CAMPOS_COMEX.filter(x => x.req)) {
    if (c.k in cambios && !cambios[c.k]) { toast(`${ETIQUETAS[c.k]} no puede quedar vacío.`, 'err'); return; }
  }
  const btn = $('btn-guardar-panel');
  btn.disabled = true; btn.textContent = 'Guardando…';
  const actualizado = await actualizarEmbarque(panelRegistro.id, cambios);
  if (!actualizado) { marcarCambios(); return; }
  panelRegistro = actualizado;
  panelModo = 'ver';
  renderPanel();
  toast(`${n} cambio${n === 1 ? '' : 's'} guardado${n === 1 ? '' : 's'}.`, 'ok');
}

async function crearEmbarque() {
  const datos = {};
  CAMPOS_COMEX.forEach(c => { datos[c.k] = leerCampo(c); });
  for (const c of CAMPOS_COMEX.filter(x => x.req)) {
    if (!datos[c.k]) { toast(`Completa: ${ETIQUETAS[c.k]}.`, 'err'); $('p-' + c.k)?.focus(); return; }
  }

  // Aviso de factura repetida (para no duplicar por error)
  const repetidos = embarques.filter(e => normalizar(e.num_factura) === normalizar(datos.num_factura));
  if (repetidos.length) {
    const ok = await confirmar({
      titulo: 'Esta factura ya existe',
      html: `<p>Ya hay ${repetidos.length} embarque${repetidos.length === 1 ? '' : 's'} con la factura <strong>${esc(datos.num_factura)}</strong>:</p>
             <ul>${repetidos.map(r => `<li>${esc(r.id_registro)} — ${esc(r.proveedor)} (creado ${fmtFechaHora(r.fecha_creacion)})${r.archivado ? ' — archivado' : ''}</li>`).join('')}</ul>
             <p>¿Registrar otro igual?</p>`,
      textoOk: 'Registrar de todos modos'
    });
    if (!ok) return;
  }

  const payload = {
    ...datos,
    cant_pallets_est: datos.cant_pallets_est ?? 0,
    cant_cajas_est: datos.cant_cajas_est ?? 0,
    cubicaje_m3: datos.cubicaje_m3 ?? 0,
    cant_camiones: obtenerCantCamiones(datos.tipo_container),
    camiones_recibidos: 0,
    estado_recepcion: 'En Espera',
    editado_por: usuarioActual()
  };

  const btn = $('btn-guardar-panel');
  btn.disabled = true; btn.textContent = 'Guardando…';
  const { data, error } = await sb.from(TABLE).insert(payload).select().single();
  if (error) {
    btn.disabled = false; btn.textContent = 'Guardar embarque';
    toast('No se guardó: ' + error.message, 'err');
    return;
  }
  embarques.unshift(data);
  llenarFiltros();
  renderTodo();
  mostrarPanel(false);
  panelModo = null;
  toast(data.id_registro ? `Embarque registrado: ${data.id_registro}` : 'Embarque registrado (sin código IMP: falta correr el script de configuración).', data.id_registro ? 'ok' : 'err');
}

async function archivar(id) {
  const f = embarques.find(x => x.id === id);
  const ok = await confirmar({
    titulo: '¿Archivar este embarque?',
    html: `<p><strong>${esc(f.id_registro)}</strong> — ${esc(f.proveedor)} (fact. ${esc(f.num_factura)})</p>
           <p class="muted">Sale del tablero y de la tabla. No se borra: lo encuentras en “Ver archivados” y lo puedes restaurar cuando quieras.</p>`,
    textoOk: '🗄 Archivar',
    peligro: true
  });
  if (!ok) return;
  const res = await actualizarEmbarque(id, { archivado: true });
  if (res) { mostrarPanel(false); panelModo = null; toast(`${f.proveedor} archivado.`, 'ok'); }
}

async function restaurar(id) {
  const f = embarques.find(x => x.id === id);
  const res = await actualizarEmbarque(id, { archivado: false });
  if (!res) return;
  toast(`${f.proveedor} restaurado.`, 'ok');
  if (panelRegistro && panelRegistro.id === id) { panelRegistro = res; renderPanel(); }
}

async function cargarHistorial(id) {
  const lista = $('p-historial');
  const { data, error } = await sb.from(HIST_TABLE).select('*').eq('embarque_id', id).order('fecha', { ascending: false }).limit(100);
  if (!lista || !panelRegistro || panelRegistro.id !== id) return;
  if (error) { lista.innerHTML = '<li class="muted">Historial no disponible. Corre el script de configuración en Supabase.</li>'; return; }
  if (!data || data.length === 0) {
    lista.innerHTML = '<li class="muted">Sin cambios registrados todavía. Desde ahora, cada cambio aparecerá aquí.</li>';
    return;
  }
  const mostrar = (campo, v) => {
    if (v === null || v === undefined || v === '') return '<em>vacío</em>';
    if (campo === 'archivado') return v === 'true' ? 'sí' : 'no';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtFecha(v);
    return esc(v);
  };
  lista.innerHTML = data.map(h => `
    <li>
      <div class="hist-meta">${fmtFechaHora(h.fecha)} — ${esc(h.usuario || 'sin nombre')}</div>
      ${h.campo === 'creado'
        ? '<div>Embarque registrado</div>'
        : `<div><strong>${esc(ETIQUETAS[h.campo] || h.campo)}:</strong> <span class="old">${mostrar(h.campo, h.valor_anterior)}</span> → <span class="new">${mostrar(h.campo, h.valor_nuevo)}</span></div>`}
    </li>`).join('');
}

// ============ EVENTOS GENERALES ============
['f-proveedor', 'f-canal', 'f-transito', 'f-recepcion'].forEach(id => $(id).addEventListener('change', renderTodo));
$('f-buscar').addEventListener('input', renderTodo);
$('btn-limpiar').addEventListener('click', () => {
  ['f-proveedor', 'f-canal', 'f-transito', 'f-recepcion', 'f-buscar'].forEach(id => { $(id).value = ''; });
  renderTodo();
});
$('chk-archivados').addEventListener('change', renderTabla);
$('btn-excel').addEventListener('click', descargarExcel);
$('btn-nuevo').addEventListener('click', abrirNuevo);
$('btn-recargar').addEventListener('click', async () => { await cargar(); toast('Datos actualizados.', 'ok'); });
$('btn-usuario').addEventListener('click', () => pedirNombre(false));
$('btn-cerrar-panel').addEventListener('click', cerrarPanel);
$('panel-overlay').addEventListener('click', cerrarPanel);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('modal').hidden && $('panel').classList.contains('open')) cerrarPanel();
});

// ============ INICIO ============
(async function iniciar() {
  setUsuario(getUsuario());
  await cargar();
  if (configOk && !usuarioActual()) await pedirNombre(true);
})();