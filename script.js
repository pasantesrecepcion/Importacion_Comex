const SUPABASE_URL = "https://cepbrsqebmpghbfvwjtb.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_TSpHDb4fmePBKrXwWn3Q1A_Q0xehq7H";
const TABLE = "embarques";
const PHOTOS_TABLE = "fotos_recepcion";
const BUCKET = "recepcion-fotos";
// Configuración de Cloudinary
const CLOUDINARY_CLOUD_NAME = "ucztvmdf";
const CLOUDINARY_UPLOAD_PRESET = "preset_recepcion";

/**
 * Miniatura ultra-liviana para la cuadrícula del modal (~15-30 KB por foto).
 * f_auto: formato automático WebP/AVIF | q_auto:eco: compresión en modo económico
 * w_350,h_350,c_fill: recorte exacto y centrado a 350x350px (cuadro fijo, sin deformar)
 */
function getThumbnailUrl(url) {
  if (!url || typeof url !== 'string') return url;
  if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;
  if (url.includes('/upload/f_auto')) return url; // ya optimizada, evita duplicar transformaciones
  return url.replace('/upload/', '/upload/f_auto,q_auto:eco,w_350,h_350,c_fill/');
}

/**
 * Versión de detalle al hacer clic en una miniatura (más pesada, pero solo se
 * descarga bajo demanda). c_limit nunca agranda, solo reduce si la original es mayor.
 */
function getFullResUrl(url) {
  if (!url || typeof url !== 'string') return url;
  if (!url.includes('res.cloudinary.com') || !url.includes('/upload/')) return url;
  if (url.includes('/upload/f_auto')) return url;
  return url.replace('/upload/', '/upload/f_auto,q_auto,w_1200,c_limit/');
}

/**
 * Deriva automáticamente la cantidad de camiones/contenedores a partir del texto
 * seleccionado en "Tipo de Contenedor / Transporte", para evitar que alguien
 * seleccione "6X40" y deje el conteo de camiones desincronizado por error humano.
 */
function obtenerCantCamiones(opcionSeleccionada) {
  if (!opcionSeleccionada) return 1;
  const opcion = opcionSeleccionada.toUpperCase().trim();

  // Carga consolidada / unidades únicas -> siempre 1 camión/unidad
  const unidadesUnicas = [
    'LCL',
    'CONTENEDOR 40 COMPARTIDO',
    'CONTENEDOR 20',
    'CONTENEDOR DE 20',
    'CONTENEDOR 40',
    '1X20',
    '1X40',
    'FCL'
  ];
  if (unidadesUnicas.includes(opcion)) return 1;

  // Flotas / múltiples unidades -> extrae el número antes de la "X" (ej: "6X40" -> 6)
  const match = opcion.match(/^(\d+)X/);
  if (match) return parseInt(match[1], 10);

  return 1; // valor de respaldo
}

const configuredOk = !SUPABASE_URL.includes("TU-PROYECTO") && !SUPABASE_ANON_KEY.includes("TU-ANON-KEY");
if (!configuredOk) document.getElementById('config-banner').style.display = 'block';

const sb = configuredOk ? supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// ---------- utilidades ----------
function toast(msg, type = 'info') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'show ' + type;
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
}

function requireConfig() {
  if (!configuredOk) {
    toast('Falta configurar Supabase (revisa CONFIG en script.js).', 'err');
    return false;
  }
  return true;
}

function toNum(v) { return v === '' || v === null || v === undefined ? null : Number(v); }
function toDateOrNull(v) { return v ? v : null; }
function fmtFecha(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
function fmtFechaHora(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ---------- tabs ----------
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
    document.getElementById(btn.dataset.tab).classList.add('active');
    btn.classList.add('active');
    if (btn.dataset.tab === 'tab-monitor') cargarMonitor();
  });
});


// TAB 1: COMEX — Nuevo embarque

// Auto-calcula la cantidad de camiones/contenedores según el tipo seleccionado
document.getElementById('n-container').addEventListener('change', (e) => {
  document.getElementById('n-camiones').value = obtenerCantCamiones(e.target.value);
});

document.getElementById('form-nuevo').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!requireConfig()) return;

  const btn = document.getElementById('btn-guardar-nuevo');
  btn.disabled = true; btn.textContent = 'Guardando...';

  const tipoContainer = document.getElementById('n-container').value;

  const payload = {
    proveedor: document.getElementById('n-proveedor').value.trim(),
    num_factura: document.getElementById('n-factura').value.trim(),
    descripcion_mercaderia: document.getElementById('n-descripcion').value.trim(),
    tipo_container: tipoContainer,
    cant_pallets_est: toNum(document.getElementById('n-pallets').value) || 0,
    cant_cajas_est: toNum(document.getElementById('n-cajas').value) || 0,
    cubicaje_m3: toNum(document.getElementById('n-cubicaje').value) || 0,
    cant_camiones: obtenerCantCamiones(tipoContainer),
    camiones_recibidos: 0,
    fecha_estimada_llegada: toDateOrNull(document.getElementById('n-eta').value),
    cedis_destino: document.getElementById('n-cedis').value,
    estado_transito: 'En Origen',
    canal_aduana: 'Pendiente',
    estado_recepcion: 'En Espera'
  };

  if (!payload.proveedor || !payload.num_factura || !payload.fecha_estimada_llegada) {
    toast('Completa los campos obligatorios (*).', 'err');
    btn.disabled = false; btn.textContent = 'Guardar Registro en Base de Datos';
    return;
  }

  const { data, error } = await sb.from(TABLE).insert(payload).select().single();

  btn.disabled = false; btn.textContent = 'Guardar Registro en Base de Datos';

  if (error) {
    toast('Error al guardar: ' + error.message, 'err');
    return;
  }

  toast(`Embarque registrado: ${data.id_registro}`, 'ok');
  document.getElementById('form-nuevo').reset();
  document.getElementById('n-pallets').value = 0;
  document.getElementById('n-cajas').value = 0;
  document.getElementById('n-cubicaje').value = 0;
  document.getElementById('n-camiones').value = 1;
});


// Búsqueda compartida por N° de factura

async function buscarEmbarquePorFactura(factura) {
  const { data, error } = await sb.from(TABLE)
    .select('*')
    .ilike('num_factura', factura.trim())
    .order('fecha_creacion', { ascending: false })
    .limit(1);
  if (error) { toast('Error al buscar: ' + error.message, 'err'); return null; }
  if (!data || data.length === 0) return null;
  return data[0];
}

// Trae TODOS los registros que coincidan (factura o id_registro), para detectar duplicados/errores
async function buscarTodosLosEmbarques(termino) {
  const t = termino.trim();
  const { data, error } = await sb.from(TABLE)
    .select('*')
    .or(`num_factura.ilike.${t},id_registro.ilike.${t}`)
    .order('fecha_creacion', { ascending: false });
  if (error) { toast('Error al buscar: ' + error.message, 'err'); return []; }
  return data || [];
}

// TAB 2: COMEX — Estado/Canal

let registroEstadoActual = null;
let registrosEstadoEncontrados = [];

async function buscarEstado() {
  if (!requireConfig()) return;
  const factura = document.getElementById('e-buscar').value;
  if (!factura.trim()) { toast('Escribe un N° de factura o ID.', 'err'); return; }

  const resultBox = document.getElementById('e-result');
  const listBox = document.getElementById('e-result-list');
  const editBox = document.getElementById('e-edit');

  const registros = await buscarTodosLosEmbarques(factura);
  registrosEstadoEncontrados = registros;

  if (registros.length === 0) {
    resultBox.className = 'result-card show';
    resultBox.innerHTML = `No se encontró ningún embarque con la factura/ID "<strong>${factura}</strong>".`;
    listBox.innerHTML = '';
    editBox.classList.remove('show');
    registroEstadoActual = null;
    return;
  }

  resultBox.className = 'result-card';
  resultBox.innerHTML = '';

  if (registros.length === 1) {
    listBox.innerHTML = '';
    seleccionarRegistroEstado(registros[0].id);
    return;
  }

  // Más de un registro con la misma factura/ID: se listan por separado para detectar duplicados/errores
  listBox.innerHTML = `
    <p style="color:var(--amber); font-weight:700; font-size:0.85rem; margin:4px 0 10px;">
      ⚠️ Se encontraron ${registros.length} registros con esa factura/ID. Revisa la fecha de creación para identificar el error.
    </p>
    ` + registros.map(r => `
      <div class="e-search-card" id="e-card-${r.id}">
        <div class="e-search-info">
          <div class="fg-title">${r.id_registro} — ${r.proveedor}</div>
          <div class="fg-line">Factura: ${r.num_factura} | Contenedor: ${r.tipo_container || '-'}</div>
          <div class="fg-line">🕒 Creado: <strong>${fmtFechaHora(r.fecha_creacion)}</strong></div>
          <div class="fg-line">Estado: ${r.estado_transito} | Canal: ${r.canal_aduana}</div>
        </div>
        <div class="e-search-actions">
          <button type="button" class="btn-secondary" style="padding:8px 14px; font-size:0.8rem;" onclick="seleccionarRegistroEstado('${r.id}')">✏️ Editar</button>
          <button type="button" class="btn-delete-factura" onclick="eliminarRegistroPorId('${r.id}')">🗑 Eliminar</button>
        </div>
      </div>
    `).join('');

  editBox.classList.remove('show');
  registroEstadoActual = null;
}

function seleccionarRegistroEstado(id) {
  const r = registrosEstadoEncontrados.find(x => String(x.id) === String(id));
  if (!r) return;

  registroEstadoActual = r;
  const editBox = document.getElementById('e-edit');

  document.querySelectorAll('.e-search-card').forEach(c => c.classList.remove('selected'));
  const card = document.getElementById(`e-card-${id}`);
  if (card) card.classList.add('selected');

  document.getElementById('e-proveedor-display').textContent = r.proveedor || '(Sin proveedor)';
  cancelarEdicionProveedor();
  document.getElementById('e-transito').value = r.estado_transito || 'En Origen';
  document.getElementById('e-canal').value = r.canal_aduana || 'Pendiente';
  document.getElementById('e-eta').value = r.fecha_estimada_llegada || '';
  document.getElementById('e-pallets').value = r.cant_pallets_est || 0;
  document.getElementById('e-cajas').value = r.cant_cajas_est || 0;
  editBox.classList.add('show');
  editBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function activarEdicionProveedor() {
  if (!registroEstadoActual) return;
  const display = document.getElementById('e-proveedor-display');
  const input = document.getElementById('e-proveedor-input');
  const btnEdit = document.getElementById('e-btn-edit-proveedor');
  const btnGuardar = document.getElementById('e-btn-guardar-proveedor');
  const btnCancelar = document.getElementById('e-btn-cancelar-proveedor');

  input.value = registroEstadoActual.proveedor || '';
  display.style.display = 'none';
  btnEdit.style.display = 'none';
  input.style.display = 'inline-block';
  btnGuardar.style.display = 'inline-flex';
  btnCancelar.style.display = 'inline-flex';
  input.focus();
  input.select();
}

function cancelarEdicionProveedor() {
  const display = document.getElementById('e-proveedor-display');
  const input = document.getElementById('e-proveedor-input');
  const btnEdit = document.getElementById('e-btn-edit-proveedor');
  const btnGuardar = document.getElementById('e-btn-guardar-proveedor');
  const btnCancelar = document.getElementById('e-btn-cancelar-proveedor');
  if (!display) return;

  display.style.display = 'inline';
  btnEdit.style.display = 'inline-flex';
  input.style.display = 'none';
  btnGuardar.style.display = 'none';
  btnCancelar.style.display = 'none';
}

async function guardarNombreProveedor() {
  if (!requireConfig() || !registroEstadoActual) return;
  const input = document.getElementById('e-proveedor-input');
  const nuevoNombre = input.value.trim();

  if (!nuevoNombre) {
    toast('El nombre del proveedor no puede quedar vacío.', 'err');
    return;
  }

  const { error } = await sb.from(TABLE).update({ proveedor: nuevoNombre }).eq('id', registroEstadoActual.id);
  if (error) { toast('Error al actualizar el proveedor: ' + error.message, 'err'); return; }

  registroEstadoActual.proveedor = nuevoNombre;
  document.getElementById('e-proveedor-display').textContent = nuevoNombre;
  cancelarEdicionProveedor();
  toast('Nombre de proveedor actualizado.', 'ok');
}

async function eliminarRegistroActual() {
  if (!registroEstadoActual) {
    toast('No hay ningún registro cargado para eliminar.', 'err');
    return;
  }
  await eliminarRegistroPorId(registroEstadoActual.id);
}

async function eliminarRegistroPorId(id) {
  if (!requireConfig()) return;
  const r = registrosEstadoEncontrados.find(x => String(x.id) === String(id));
  const etiqueta = r ? `${r.id_registro} (creado ${fmtFechaHora(r.fecha_creacion)})` : id;
  const ok = confirm(`¿Eliminar el registro ${etiqueta}? Esta acción no se puede deshacer.`);
  if (!ok) return;

  // .select() nos permite ver qué filas realmente se borraron. Si RLS bloquea el
  // DELETE sin permiso, Supabase no da error, pero data queda vacío (0 filas afectadas).
  const { data, error } = await sb.from(TABLE).delete().eq('id', id).select();

  if (error) { toast('Error al eliminar: ' + error.message, 'err'); return; }

  if (!data || data.length === 0) {
    toast('⚠️ No se eliminó ningún registro. Probablemente falta el permiso DELETE (RLS) en Supabase.', 'err');
    return;
  }

  toast('Registro eliminado.', 'ok');
  buscarEstado();
}

async function guardarEstado() {
  if (!requireConfig() || !registroEstadoActual) return;
  const btn = document.getElementById('btn-guardar-estado');
  btn.disabled = true; btn.textContent = 'Guardando...';

  const payload = {
    estado_transito: document.getElementById('e-transito').value,
    canal_aduana: document.getElementById('e-canal').value,
    fecha_estimada_llegada: toDateOrNull(document.getElementById('e-eta').value),
    cant_pallets_est: toNum(document.getElementById('e-pallets').value),
    cant_cajas_est: toNum(document.getElementById('e-cajas').value)
  };

  const { error } = await sb.from(TABLE).update(payload).eq('id', registroEstadoActual.id);
  btn.disabled = false; btn.textContent = 'Guardar Actualización';

  if (error) { toast('Error al actualizar: ' + error.message, 'err'); return; }
  toast('Estado actualizado correctamente.', 'ok');
  buscarEstado();
}

// TAB 3: LOGÍSTICA — Recepción + fotos

let registroRecepcionActual = null;
let archivosFotosSeleccionados = [];

async function buscarRecepcion() {
  if (!requireConfig()) return;
  const factura = document.getElementById('r-buscar').value;
  if (!factura.trim()) { toast('Escribe un N° de factura.', 'err'); return; }

  const r = await buscarEmbarquePorFactura(factura);
  const resultBox = document.getElementById('r-result');
  const editBox = document.getElementById('r-edit');

  if (!r) {
    resultBox.className = 'result-card show';
    resultBox.innerHTML = `No se encontró ningún embarque con la factura "<strong>${factura}</strong>".`;
    editBox.classList.remove('show');
    registroRecepcionActual = null;
    return;
  }

  registroRecepcionActual = r;
  resultBox.className = 'result-card show';
  const totalCam = r.cant_camiones || 1;
  const recCam = r.camiones_recibidos || 0;
  resultBox.innerHTML = `
    <div class="rc-title">${r.id_registro} — ${r.proveedor}</div>
    <div class="rc-line">Factura: ${r.num_factura} | Pallets estimados: ${r.cant_pallets_est} | Cajas estimadas: ${r.cant_cajas_est}</div>
    <div class="rc-line">Canal aduana: ${r.canal_aduana} | Estado tránsito: ${r.estado_transito}</div>
    <div class="rc-line">🚛 Camiones ya recibidos: <strong>${recCam} / ${totalCam}</strong></div>
  `;
  document.getElementById('r-fecha-real').value = r.fecha_real_llegada || '';
  document.getElementById('r-fecha-oc').value = r.fecha_entrega_oc || '';
  document.getElementById('r-oc').value = r.orden_compra || '';
  document.getElementById('r-estado').value = r.estado_recepcion || 'En Espera';
  document.getElementById('r-pallets').value = r.pallets_recibidos ?? '';
  document.getElementById('r-cajas').value = r.cajas_recibidas ?? '';
  document.getElementById('r-skus').value = r.sku_recibidos ?? '';
  document.getElementById('r-camiones-entrega').value = 0;
  document.getElementById('r-camiones-info').textContent =
    `Ya recibidos: ${recCam} de ${totalCam}. Escribe aquí solo los camiones que llegan en ESTA entrega (se suman al acumulado).`;
  archivosFotosSeleccionados = [];
  document.getElementById('r-fotos-preview').innerHTML = '';
  document.getElementById('r-fotos-input').value = '';
  editBox.classList.add('show');
}

function previsualizarFotos(event) {
  archivosFotosSeleccionados = Array.from(event.target.files);
  const preview = document.getElementById('r-fotos-preview');
  preview.innerHTML = '';
  archivosFotosSeleccionados.forEach(file => {
    const img = document.createElement('img');
    img.src = URL.createObjectURL(file);
    preview.appendChild(img);
  });
}

async function uploadToCloudinary(file) {
  if (!file) throw new Error("No se ha seleccionado ningún archivo.");

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const errData = await response.json();
    throw new Error(errData.error?.message || "Error al subir la imagen a Cloudinary");
  }

  const data = await response.json();
  return data.secure_url;
}

async function subirFotos(embarqueId) {
  if (!archivosFotosSeleccionados || archivosFotosSeleccionados.length === 0) {
    return [];
  }

  const urlsSubidas = [];

  for (let i = 0; i < archivosFotosSeleccionados.length; i++) {
    const file = archivosFotosSeleccionados[i];
    toast(`Subiendo foto ${i + 1} de ${archivosFotosSeleccionados.length}...`, 'info');

    const photoUrl = await uploadToCloudinary(file);

    const { data, error } = await sb
      .from(PHOTOS_TABLE)
      .insert([
        {
          embarque_id: embarqueId,
          url: photoUrl,
          created_at: new Date().toISOString()
        }
      ]);

    if (error) {
      console.error("Error al registrar foto en Supabase:", error);
      throw error;
    }

    urlsSubidas.push(photoUrl);
  }

  return urlsSubidas;
}

async function guardarRecepcion() {
  if (!registroRecepcionActual) {
    toast("Primero debes buscar y seleccionar un embarque", "err");
    return;
  }

  const btn = document.getElementById('btn-guardar-recepcion');
  btn.disabled = true; btn.textContent = 'Guardando...';

  try {
    if (archivosFotosSeleccionados.length > 0) {
      toast("Iniciando subida de fotos...", "info");
      await subirFotos(registroRecepcionActual.id);
    }

    toast("Guardando datos de recepción...", "info");

    const totalCam = registroRecepcionActual.cant_camiones || 1;
    const yaRecibidos = registroRecepcionActual.camiones_recibidos || 0;
    const nuevosCamiones = toNum(document.getElementById('r-camiones-entrega').value) || 0;
    const camionesRecibidosTotal = Math.min(yaRecibidos + nuevosCamiones, totalCam);

    const payload = {
      fecha_real_llegada: toDateOrNull(document.getElementById('r-fecha-real').value),
      fecha_entrega_oc: toDateOrNull(document.getElementById('r-fecha-oc').value),
      orden_compra: document.getElementById('r-oc').value.trim(),
      estado_recepcion: document.getElementById('r-estado').value,
      pallets_recibidos: toNum(document.getElementById('r-pallets').value),
      cajas_recibidas: toNum(document.getElementById('r-cajas').value),
      sku_recibidos: toNum(document.getElementById('r-skus').value),
      camiones_recibidos: camionesRecibidosTotal
    };

    const { error } = await sb
      .from(TABLE)
      .update(payload)
      .eq('id', registroRecepcionActual.id);

    if (error) throw error;

    toast(`¡Recepción guardada! Camiones: ${camionesRecibidosTotal}/${totalCam}.`, "ok");
    archivosFotosSeleccionados = [];
    registroRecepcionActual.camiones_recibidos = camionesRecibidosTotal;

  } catch (err) {
    console.error("Error en guardarRecepcion:", err);
    toast("Ocurrió un error: " + err.message, "err");
  } finally {
    btn.disabled = false; btn.textContent = 'Guardar Recepción';
  }
}

// ==========================================================
// TAB 4: MONITOR
// ==========================================================
let datosMonitorGlobal = [];
let galeriaFotosData = {};
let soloCedisPendientes = false;

// Un registro se considera "cerrado" (ya no ocupa proceso/puerta) cuando fue
// Finalizado o Recibido con Novedad — mismo criterio que ya usaba el roadmap.
function esRecepcionCerrada(estRec) {
  const e = (estRec || '').toLowerCase().trim();
  return e.includes('finalizado') || e.includes('recibido con novedad');
}
// Está físicamente en CEDIS pero aún no se cerró su recepción -> sigue ocupando puerta.
function ocupaPuertaCedis(f) {
  const estTr = (f.estado_transito || '').toLowerCase();
  return estTr.includes('cedis') && !esRecepcionCerrada(f.estado_recepcion);
}

function abrirGaleriaFotos(embarqueId) {
  const fotos = galeriaFotosData[embarqueId] || [];
  const grid = document.getElementById('foto-modal-grid');
  const title = document.getElementById('foto-modal-title');

  if (fotos.length === 0) {
    grid.innerHTML = '<p style="color:#64748b;">No hay fotos disponibles para este embarque.</p>';
  } else {
    grid.innerHTML = fotos.map(url => {
      const urlMiniatura = getThumbnailUrl(url);  // ultra-liviana, ~15-30 KB, para la cuadrícula
      const urlGrande = getFullResUrl(url);        // solo se descarga si el usuario hace clic
      return `
        <a href="${urlGrande}" target="_blank" rel="noopener" class="foto-modal-thumb">
          <img src="${urlMiniatura}" alt="Foto de recepción" loading="lazy">
        </a>
      `;
    }).join('');
  }

  title.textContent = `📷 Fotos de Recepción (${fotos.length})`;
  document.getElementById('foto-modal-overlay').classList.add('show');
}

function cerrarGaleriaFotos(event) {
  if (event && event.target !== event.currentTarget && event.type === 'click') return;
  document.getElementById('foto-modal-overlay').classList.remove('show');
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') cerrarGaleriaFotos();
});

async function cargarMonitor() {
  if (!requireConfig()) {
    document.getElementById('tabla-body').innerHTML =
      '<tr><td colspan="14" style="text-align:center;">Configura Supabase para ver los datos.</td></tr>';
    return;
  }

  const { data, error } = await sb.from(TABLE).select('*').order('fecha_creacion', { ascending: false });
  if (error) { toast('Error cargando monitor: ' + error.message, 'err'); return; }

  const { data: fotos } = await sb.from(PHOTOS_TABLE).select('embarque_id, url');
  fotosPorEmbarque = {};
  (fotos || []).forEach(f => {
    if (!fotosPorEmbarque[f.embarque_id]) fotosPorEmbarque[f.embarque_id] = [];
    fotosPorEmbarque[f.embarque_id].push(f.url);
  });

  datosMonitorGlobal = data;
  renderizarMonitor();
}

function renderizarMonitor() {
  const filas = datosMonitorGlobal;

  const skus = filas.reduce((s, f) => s + (f.sku_recibidos || 0), 0);
  const pallets = filas.reduce((s, f) => s + (f.pallets_recibidos ?? f.cant_pallets_est ?? 0), 0);
  const cajas = filas.reduce((s, f) => s + (f.cajas_recibidas ?? f.cant_cajas_est ?? 0), 0);
  const cubicaje = filas.reduce((s, f) => s + (Number(f.cubicaje_m3) || 0), 0);
  const proveedores = new Set(filas.map(f => f.proveedor)).size;
  const diasValidos = filas.filter(f => f.dias_almacenaje !== null && f.dias_almacenaje !== undefined);
  const promDias = diasValidos.length
    ? (diasValidos.reduce((s, f) => s + f.dias_almacenaje, 0) / diasValidos.length).toFixed(1)
    : '0.0';

  document.getElementById('kpi-skus').innerText = skus;
  document.getElementById('kpi-dias').innerText = promDias + ' días';
  document.getElementById('kpi-pallets').innerText = 'Pallets: ' + pallets;
  document.getElementById('kpi-cajas').innerText = 'Cajas: ' + cajas;
  document.getElementById('kpi-provs').innerText = proveedores;
  document.getElementById('kpi-m3').innerText = cubicaje.toFixed(1) + ' m³';

  // Conteo automático: registros ya en CEDIS que aún no cierran su recepción
  // (siguen ocupando una puerta de embarque).
  const enCedisPend = filas.filter(ocupaPuertaCedis).length;
  document.getElementById('kpi-cedis-pend-val').innerText = enCedisPend;
  const kpiCedisCard = document.getElementById('kpi-cedis-pendiente');
  kpiCedisCard.classList.toggle('kpi-alerta-critica', enCedisPend > 0);

  const badgeCedis = document.getElementById('badge-cedis-pendiente');
  if (enCedisPend > 0) {
    badgeCedis.textContent = enCedisPend;
    badgeCedis.style.display = 'inline-flex';
  } else {
    badgeCedis.style.display = 'none';
  }

  const provSelect = document.getElementById('f-proveedor');
  const provAnterior = provSelect.value;
  const provs = [...new Set(filas.map(f => f.proveedor))];
  provSelect.innerHTML = '<option value="">Todos</option>' + provs.map(p => `<option value="${p}">${p}</option>`).join('');
  provSelect.value = provAnterior;

  const transSelect = document.getElementById('f-transito');
  const transAnterior = transSelect.value;
  const estados = [...new Set(filas.map(f => f.estado_transito))];
  transSelect.innerHTML = '<option value="">Todos</option>' + estados.map(e => `<option value="${e}">${e}</option>`).join('');
  transSelect.value = transAnterior;

  filtrarMonitor();
}

function toggleCedisPendientes() {
  soloCedisPendientes = !soloCedisPendientes;
  document.getElementById('kpi-cedis-pendiente').classList.toggle('active', soloCedisPendientes);
  filtrarMonitor();
}

function claseCanal(canal) {
  const c = (canal || '').toLowerCase();
  if (c.includes('rojo')) return 'canal-rojo';
  if (c.includes('amarillo')) return 'canal-amarillo';
  if (c.includes('verde')) return 'canal-verde';
  return 'canal-pendiente';
}

function crearHtmlTarjeta(f, camionesEnEstaTarjeta, totalCamiones, esRecibidoParcial) {
  const esLCL = (f.tipo_container || '').toUpperCase() === 'LCL';
  const esFlotaGrande = totalCamiones > 2;
  const esUrgente = totalCamiones >= 5;

  let clases = 'prov-card';
  if (esFlotaGrande) clases += ' card-flota-grande';
  if (esUrgente) clases += ' card-urgente';
  if (esLCL) clases += ' card-lcl';

  const badgeUrgente = esUrgente ? `<span class="badge-urgente">🔥 URGENTE</span>` : '';
  const tagLCL = esLCL ? `<span class="tag-lcl">LCL</span>` : '';
  const etiquetaParcial = esRecibidoParcial ? `<span class="tag-parcial">Recibido parcial</span>` : '';

  // 1. Convertimos a números exactos
  const recCam = Number(f.camiones_recibidos || 0);
  const totalCam = Number(totalCamiones || f.cant_camiones || 1);

  // 2. SOLO se oculta si ya se registró la recepción física del TOTAL de camiones en el formulario
  const recepcionCompleta = recCam >= totalCam;

  const fleetBadgeHtml = recepcionCompleta
    ? ''
    : `<div class="fleet-badge">🚛 ${camionesEnEstaTarjeta}/${totalCamiones} camiones</div>`;

  return `
    <div class="${clases}" onclick="this.classList.toggle('expanded')" role="button" tabindex="0"
         onkeydown="if(event.key==='Enter'||event.key===' '){this.classList.toggle('expanded');event.preventDefault();}">
      <div class="card-header-compact">
        ${badgeUrgente}
        <div class="prov-name">${f.proveedor}</div>
        ${fleetBadgeHtml}
        ${tagLCL} ${etiquetaParcial}
        <span class="card-toggle-hint">▾</span>
      </div>
      <div class="card-details">
        <div class="prov-detail"><strong>Fact:</strong> ${f.num_factura}</div>
        <div class="prov-detail"><strong>Pallets:</strong> ${f.pallets_recibidos ?? f.cant_pallets_est} | <strong>Cajas:</strong> ${f.cajas_recibidas ?? f.cant_cajas_est}</div>
        <div class="prov-detail"><strong>📅 ETA:</strong> ${fmtFecha(f.fecha_estimada_llegada)}</div>
        <span class="canal-tag ${claseCanal(f.canal_aduana)}">Canal: ${f.canal_aduana}</span>
      </div>
    </div>
  `;
}

function filtrarMonitor() {
  const fProv = document.getElementById('f-proveedor').value.toLowerCase();
  const fCanal = document.getElementById('f-canal').value.toLowerCase();
  const fTrans = document.getElementById('f-transito').value.toLowerCase();
  const fRecepcion = document.getElementById('f-recepcion').value.toLowerCase();
  const fBuscar = document.getElementById('f-buscar').value.toLowerCase();

  const filtrados = datosMonitorGlobal.filter(f => {
    const mProv = !fProv || (f.proveedor || '').toLowerCase() === fProv;
    const mCanal = !fCanal || (f.canal_aduana || '').toLowerCase() === fCanal;
    const mTrans = !fTrans || (f.estado_transito || '').toLowerCase() === fTrans;
    const mRecepcion = !fRecepcion || (f.estado_recepcion || '').toLowerCase() === fRecepcion;
    const mBuscar = !fBuscar
      || (f.num_factura || '').toLowerCase().includes(fBuscar)
      || (f.proveedor || '').toLowerCase().includes(fBuscar)
      || (f.id_registro || '').toLowerCase().includes(fBuscar);
    const mCedisPend = !soloCedisPendientes || ocupaPuertaCedis(f);
    return mProv && mCanal && mTrans && mRecepcion && mBuscar && mCedisPend;
  });

  const stacks = {
    origen: document.getElementById('stack-origen'),
    transito: document.getElementById('stack-transito'),
    puerto: document.getElementById('stack-puerto'),
    frontera: document.getElementById('stack-frontera'),
    aduana: document.getElementById('stack-aduana'),
    cedis: document.getElementById('stack-cedis')
  };

  const tarjetasPorColumna = { origen: [], transito: [], puerto: [], frontera: [], aduana: [], cedis: [] };

  // 1. FILTRO AJUSTADO: Solo se excluyen los estados finales "finalizado" y "recibido con novedad"
  const activosRuta = filtrados.filter(f => !esRecepcionCerrada(f.estado_recepcion));

  function bucketDeEstado(estTr) {
    if (estTr.includes('frontera')) return 'frontera';
    if (estTr.includes('puerto')) return 'puerto';
    if (estTr.includes('aduana')) return 'aduana';
    if (estTr.includes('tránsito') || estTr.includes('transito')) return 'transito';
    if (estTr.includes('cedis') || estTr.includes('arribo')) return 'cedis';
    return 'origen';
  }

  activosRuta.forEach(f => {
    const totalCam = f.cant_camiones || 1;
    const recCam = Math.min(f.camiones_recibidos || 0, totalCam);
    const pendCam = totalCam - recCam;

    // 2. REGLA ELIMINADA: Ya no se oculta automáticamente si recCam >= totalCam.
    // Permanecerá visible en la columna CEDIS mientras no pase a "Finalizado" o "Recibido con Novedad".

    const bucket = bucketDeEstado((f.estado_transito || '').toLowerCase());

    if (recCam > 0 && bucket !== 'cedis') {
      // Split visual para entregas parciales en camino
      tarjetasPorColumna[bucket].push({ camiones: pendCam, html: crearHtmlTarjeta(f, pendCam, totalCam, false) });
      tarjetasPorColumna.cedis.push({ camiones: recCam, html: crearHtmlTarjeta(f, recCam, totalCam, true) });
    } else {
      const cantMostrada = bucket === 'cedis' ? Math.max(recCam, 0) || totalCam : totalCam;
      tarjetasPorColumna[bucket].push({ camiones: totalCam, html: crearHtmlTarjeta(f, cantMostrada, totalCam, bucket === 'cedis' && recCam > 0) });
    }
  });

  // Ordenamiento automático
  Object.keys(stacks).forEach(key => {
    const ordenado = tarjetasPorColumna[key].sort((a, b) => b.camiones - a.camiones);
    stacks[key].innerHTML = ordenado.map(t => t.html).join('');
  });

  // Renderizado de la tabla inferior
  const tbody = document.getElementById('tabla-body');
  if (filtrados.length === 0) {
    tbody.innerHTML = '<tr><td colspan="14" style="text-align:center;">No se encontraron registros.</td></tr>';
    return;
  }

  tbody.innerHTML = filtrados.map(f => {
    const canalStyle = { verde: 'color:#15803d;font-weight:bold;', amarillo: 'color:#b45309;font-weight:bold;', rojo: 'color:#b91c1c;font-weight:bold;' };
    const cKey = claseCanal(f.canal_aduana).replace('canal-', '');
    const fotos = fotosPorEmbarque[f.id] || (f.foto_url ? [f.foto_url] : []);
    galeriaFotosData[f.id] = fotos;
    const fotosHtml = fotos.length
      ? `<button type="button" class="foto-link" data-embarque-id="${f.id}" onclick="abrirGaleriaFotos(this.dataset.embarqueId)">📷 ${fotos.length}</button>`
      : '-';

    return `
      <tr>
        <td><code>${f.id_registro}</code></td>
        <td><strong>${f.proveedor}</strong></td>
        <td>${f.num_factura}</td>
        <td>${f.cant_pallets_est} / ${f.pallets_recibidos ?? '-'}</td>
        <td>${f.cant_cajas_est} / ${f.cajas_recibidas ?? '-'}</td>
        <td>${f.cubicaje_m3 ?? '-'}</td>
        <td>${fmtFecha(f.fecha_real_llegada)}</td>
        <td>${fmtFecha(f.fecha_entrega_oc)}</td>
        <td><strong>${f.dias_almacenaje ?? '-'}</strong></td>
        <td>${f.sku_recibidos ?? '-'}</td>
        <td><span style="${canalStyle[cKey] || ''}">${f.canal_aduana}</span></td>
        <td>${f.estado_transito}</td>
        <td>${f.estado_recepcion}</td>
        <td>${fotosHtml}</td>
      </tr>
    `;
  }).join('');
}