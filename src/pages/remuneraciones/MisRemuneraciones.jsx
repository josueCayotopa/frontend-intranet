import { useEffect, useState, useCallback } from 'react';
import { getPeriodos, getBoleta, getBoletasVistas, registrarVisBoleta, confirmarBoleta, observarBoleta, avisarCambioBoletas, getBoletasPendientes } from '../../api/erp';
import { formatCurrency, formatDateFromISO, MESES } from '../../utils/formatters';

const ROJO = '#B11A1A';
const GRIS = '#8B8889';

// Color por año — se repite cíclicamente si hay más de 5 años
const PALETA_AÑOS = [
  { bg: '#fdf2f2', border: '#fca5a5', texto: '#B11A1A', badge: '#B11A1A' }, // rojo
  { bg: '#eff6ff', border: '#93c5fd', texto: '#1d4ed8', badge: '#1d4ed8' }, // azul
  { bg: '#f0fdf4', border: '#86efac', texto: '#15803d', badge: '#15803d' }, // verde
  { bg: '#faf5ff', border: '#c4b5fd', texto: '#6d28d9', badge: '#6d28d9' }, // violeta
  { bg: '#fff7ed', border: '#fdba74', texto: '#c2410c', badge: '#c2410c' }, // naranja
];

function colorDeAnio(anio, añosOrdenados) {
  const idx = añosOrdenados.indexOf(String(anio));
  return PALETA_AÑOS[idx % PALETA_AÑOS.length];
}

// Estado de cada tarjeta de período (EST_ENTREGA del log de visualización)
const ESTADO_TARJETA = {
  ENTREGADA: { texto: 'Falta conformidad', color: '#d97706', borde: '#fcd34d' },
  OBSERVADA: { texto: 'Observada',         color: '#c2410c', borde: '#fdba74' },
  CONFORME:  { texto: 'Conforme',          color: '#16a34a', borde: '#86efac' },
};

// ── Helpers ────────────────────────────────────────────────────────────────
function nombreMes(mes) {
  const n = parseInt(mes, 10);
  return (n >= 1 && n <= 12) ? MESES[n] : '—';
}

function periodoLabel(anio, mes) {
  return `${nombreMes(mes)} ${anio}`;
}

// ── Skeleton ───────────────────────────────────────────────────────────────
function SkeletonPeriodos() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 animate-pulse">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="h-20 bg-gray-100 rounded-2xl" />
      ))}
    </div>
  );
}

function SkeletonBoleta() {
  return (
    <div className="animate-pulse space-y-3">
      <div className="h-24 bg-gray-100 rounded-2xl" />
      <div className="h-32 bg-gray-100 rounded-2xl" />
      <div className="h-48 bg-gray-100 rounded-2xl" />
    </div>
  );
}

// ── Modal de la boleta ─────────────────────────────────────────────────────
// Pie de la boleta: el trabajador revisa los montos y da su conformidad u
// observa la boleta (la observación llega a RR.HH.). Requiere la recepción registrada.
function Revision({ periodo, revision, onCambio }) {
  const [modo,     setModo]     = useState(null);   // null | 'observar'
  const [texto,    setTexto]    = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error,    setError]    = useState('');

  if (!revision) return null; // se abrió "sin registrar": no hay registro que marcar

  if (revision.est === 'CONFORME') {
    return (
      <div className="flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold"
        style={{ background: '#f0fdf4', color: '#15803d' }}>
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        Diste tu conformidad con esta boleta{revision.fecConforme ? ` el ${formatDateFromISO(revision.fecConforme)}` : ''}.
      </div>
    );
  }

  const enviar = async (accion) => {
    setEnviando(true);
    setError('');
    try {
      if (accion === 'conforme') {
        const { data } = await confirmarBoleta(periodo);
        onCambio(periodo, { est: 'CONFORME', fecConforme: data.data?.fec_firma_conforme ?? new Date().toISOString() });
      } else {
        const { data } = await observarBoleta(periodo, texto.trim());
        onCambio(periodo, {
          est: 'OBSERVADA',
          obs: data.data?.obs_trabajador ?? texto.trim(),
          fecObs: data.data?.fec_observacion ?? new Date().toISOString(),
        });
        setModo(null);
      }
      avisarCambioBoletas();
    } catch (err) {
      setError(err.response?.data?.message ?? 'No se pudo registrar. Intenta de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  const observada = revision.est === 'OBSERVADA';

  return (
    <div className="rounded-2xl border border-gray-100 px-4 py-4 space-y-3">
      {observada && (
        <div className="rounded-xl px-4 py-3 text-sm" style={{ background: '#fffbeb', color: '#92400e' }}>
          <p className="font-bold">Observaste esta boleta{revision.fecObs ? ` el ${formatDateFromISO(revision.fecObs)}` : ''}.</p>
          {revision.obs && <p className="mt-1 whitespace-pre-line">&ldquo;{revision.obs}&rdquo;</p>}
          <p className="mt-1 text-xs">Recursos Humanos revisará tu observación. Cuando esté resuelta puedes dar tu conformidad.</p>
        </div>
      )}

      {modo === 'observar' ? (
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-gray-700" htmlFor="obs-boleta">
            ¿Qué no está correcto en tu boleta?
          </label>
          <textarea id="obs-boleta" rows={3} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)}
            placeholder="Ej.: No figura el pago de mis horas extra del 15 de octubre."
            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-200" />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-gray-400">{texto.length}/500</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setModo(null); setError(''); }} disabled={enviando}
                className="px-4 py-2 rounded-xl text-sm font-semibold border" style={{ borderColor: '#e5e7eb', color: GRIS }}>
                Cancelar
              </button>
              <button type="button" onClick={() => enviar('observar')} disabled={enviando || texto.trim().length < 5}
                className="px-4 py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={{ background: '#d97706' }}>
                {enviando ? 'Enviando…' : 'Enviar observación'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="flex-1 text-sm text-gray-600">
            {observada ? '¿Ya se resolvió tu observación?' : 'Revisa los montos de tu boleta. ¿Está todo correcto?'}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setModo('observar'); setTexto(observada ? (revision.obs ?? '') : ''); }} disabled={enviando}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold border transition active:scale-95"
              style={{ borderColor: '#fcd34d', color: '#92400e', background: '#fffbeb' }}>
              {observada ? 'Editar observación' : 'Tengo una observación'}
            </button>
            <button type="button" onClick={() => enviar('conforme')} disabled={enviando}
              className="px-4 py-2.5 rounded-xl text-sm font-bold text-white transition active:scale-95 disabled:opacity-60"
              style={{ background: '#15803d' }}>
              {enviando ? 'Registrando…' : 'Estoy conforme'}
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}

function ModalBoleta({ periodo, onClose, revision, onCambio }) {
  const [boleta,  setBoleta]  = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');

  useEffect(() => {
    getBoleta(periodo)
      .then(({ data }) => setBoleta(data.data))
      .catch((err) => setError(err.response?.data?.message ?? 'No se pudo cargar la boleta.'))
      .finally(() => setLoading(false));
  }, [periodo]);

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-start justify-center p-3 md:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl my-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-bold text-gray-800">
            Boleta de Remuneración — {periodoLabel(periodo.slice(0,4), periodo.slice(4,6))}
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 transition-colors"
          >✕</button>
        </div>

        {/* Contenido */}
        <div className="p-4 md:p-6">
          {loading && <SkeletonBoleta />}
          {error   && (
            <div className="text-center py-10 text-red-500 font-medium">{error}</div>
          )}
          {!loading && !error && boleta && (
            <div className="space-y-4">
              <BoletaContent boleta={boleta} />
              <Revision periodo={periodo} revision={revision} onCambio={onCambio} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Contenido completo de la boleta (fiel al formato impreso) ───────────────
function BoletaContent({ boleta }) {
  const { cabecera: c, ingresos, descuentos, aportaciones, totales } = boleta;

  const maxRows = Math.max(ingresos.length, descuentos.length, aportaciones.length, 1);
  const rows = Array.from({ length: maxRows }, (_, i) => ({
    ingreso:    ingresos[i]    ?? null,
    descuento:  descuentos[i]  ?? null,
    aportacion: aportaciones[i] ?? null,
  }));

  return (
    <div className="text-xs md:text-sm font-mono space-y-0 print:text-[10px]">

      {/* ── Encabezado empresa ── */}
      <div className="border border-gray-300 rounded-t-xl p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          {/* Logo */}
          <div className="shrink-0">
            <img
              src={c.logo_url || '/logo.png'}
              alt={c.empresa_nombre || 'Logo empresa'}
              className="h-14 object-contain"
              onError={(e) => { e.target.style.display = 'none'; }}
            />
          </div>
          {/* Empresa info */}
          <div className="flex-1 space-y-0.5">
            <p className="font-bold text-sm text-gray-900">{c.empresa_nombre}</p>
            <p className="text-gray-600">{c.empresa_direccion}</p>
            <p className="text-gray-600">RUC N°: <span className="font-semibold">{c.empresa_ruc}</span></p>
            <p className="text-gray-600">CODIGO&nbsp;&nbsp;&nbsp;<span className="font-semibold">{c.cod_personal}</span></p>
          </div>
          {/* Periodo */}
          <div className="text-right shrink-0 space-y-1">
            <p className="text-gray-600">MES &nbsp;&nbsp;&nbsp;: <span className="font-semibold">
              {/* RANGO_FECHA = "DEL 01/03/2026 AL 31/03/2026" → [1]="01/03/2026" → split('/')[1]="03" */}
              {nombreMes(c.rango_fecha?.split(' ')?.[1]?.split('/')?.[1] ?? '')}
            </span></p>
            <p className="text-gray-600">PERIODO : <span className="font-semibold">{c.rango_fecha}</span></p>
          </div>
        </div>

        <div className="mt-3 text-center border-t border-gray-200 pt-2">
          <p className="font-black text-base tracking-wider text-gray-900">BOLETA DE REMUNERACION MENSUAL</p>
        </div>
      </div>

      {/* ── Datos del trabajador ── */}
      <div className="border border-t-0 border-gray-300 p-4 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1">
        {/* Columna izquierda */}
        <div className="space-y-1">
          <DatoRow label="Apellidos y Nombres" value={c.trabajador} />
          <DatoRow label="DNI"                 value={c.dni} />
          <DatoRow label="Fecha de Ingreso"    value={formatDateFromISO(c.fecha_ingreso)} />
          <DatoRow label="Area"                value={c.area} />
          <DatoRow label="Cargo"               value={c.cargo} />
          <DatoRow label="Personal de Confianza" value={c.per_confianza ? 'SI' : 'NO'} />
          <DatoRow label="AFP / ONP"           value={c.afp ?? 'NINGUNA'} />
          <DatoRow label="CUSPP"               value={c.cuspp ?? 'X'} />
          <DatoRow label="Cuenta de Haberes"   value={c.cuenta_haberes} />
        </div>
        {/* Columna derecha */}
        <div className="space-y-1">
          <DatoRow label="Tipo de trabajador"  value={c.tipo_empleado} />
          <DatoRow label="Sueldo Básico"       value={formatCurrency(c.sueldo)} />
          <DatoRow label="Horas de trabajo"    value={c.horas_trabajadas} />
          <DatoRow label="Días laborados"      value={c.num_dias} />
          <DatoRow label="Días No Laborados"   value="" />
          <DatoRow label="Días Subsidiados"    value="" />
          <DatoRow label="Días de Vacaciones"  value={c.dias_vac} />
          <DatoRow label="Hor.Extras 25%"      value={`${c.hextra ?? '0.00'}`} />
        </div>
      </div>

      {/* ── Tabla de conceptos ── */}
      <div className="border border-t-0 border-gray-300 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-gray-300 bg-gray-50">
              <th className="text-left px-3 py-2 font-bold border-r border-gray-200 w-1/3">Ingresos</th>
              <th className="text-right px-3 py-2 font-bold border-r border-gray-200 w-[10%]">Importe</th>
              <th className="text-left px-3 py-2 font-bold border-r border-gray-200 w-1/3">Descuentos</th>
              <th className="text-right px-3 py-2 font-bold border-r border-gray-200 w-[10%]">Importe</th>
              <th className="text-left px-3 py-2 font-bold border-r border-gray-200 w-[18%]">Aportaciones</th>
              <th className="text-right px-3 py-2 font-bold w-[10%]">Importe</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-b border-gray-100 last:border-0">
                <td className="px-3 py-1.5 border-r border-gray-100 truncate max-w-[200px]">
                  {row.ingreso?.concepto ?? ''}
                </td>
                <td className="px-3 py-1.5 text-right border-r border-gray-100 tabular-nums">
                  {row.ingreso ? formatCurrency(row.ingreso.importe) : ''}
                </td>
                <td className="px-3 py-1.5 border-r border-gray-100 truncate max-w-[200px]">
                  {row.descuento?.concepto ?? ''}
                </td>
                <td className="px-3 py-1.5 text-right border-r border-gray-100 tabular-nums">
                  {row.descuento ? formatCurrency(row.descuento.importe) : ''}
                </td>
                <td className="px-3 py-1.5 border-r border-gray-100 truncate max-w-[150px]">
                  {row.aportacion?.concepto ?? ''}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {row.aportacion ? formatCurrency(row.aportacion.importe) : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── Totales ── */}
      <div className="border border-t-0 border-gray-300 rounded-b-xl p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <TotalBox label="TOTAL INGRESOS"   value={totales.ingresos}   color="text-gray-800" />
          <TotalBox label="TOTAL DESCUENTOS" value={totales.descuentos} color="text-gray-800" />
          <TotalBox label="TOTAL APORTES"    value={totales.aportes}    color="text-gray-800" />
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1">TOTAL NETO</p>
            <p
              className="text-2xl font-black tabular-nums"
              style={{ color: ROJO }}
            >
              {formatCurrency(totales.neto)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function DatoRow({ label, value }) {
  return (
    <div className="flex gap-2 text-xs">
      <span className="text-gray-500 shrink-0 w-44">{label}</span>
      <span className="text-gray-400">:</span>
      <span className="font-semibold text-gray-800 truncate">{value ?? ''}</span>
    </div>
  );
}

function TotalBox({ label, value, color }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${color}`}>{formatCurrency(value)}</p>
    </div>
  );
}

// ── Acuse de recepción: primera vez que se abre la boleta ──────────────────
// Registra la visualización (SP_INTRANET_REGISTRAR_VIS_BOLETA). La conformidad u
// observación se da después, al pie de la boleta.
function ModalPrimeraVez({ periodo, onConfirmar, onCancelar, onSaltarRegistro, cargando, errorLog }) {
  const anio    = periodo.slice(0, 4);
  const mes     = parseInt(periodo.slice(4, 6), 10);
  const hayError = Boolean(errorLog);

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 flex flex-col items-center gap-4">

        {/* Ícono */}
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center"
          style={{ background: '#fef2f2' }}
        >
          <svg className="w-8 h-8" fill="none" stroke={ROJO} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>

        {/* Texto */}
        <div className="text-center">
          <h3 className="text-lg font-bold text-gray-900">
            Boleta de {nombreMes(mes)} {anio}
          </h3>
          {!hayError && (
            <p className="text-sm text-gray-500 mt-2 leading-relaxed">
              Al continuar <b className="text-gray-700">confirmas haber recibido</b> tu boleta de
              remuneraciones de este período. Quedarán registradas la fecha y la hora.
            </p>
          )}
          {!hayError && (
            <p className="text-xs text-gray-400 mt-2 leading-relaxed">
              Después revisa los montos y, al final de la boleta, indica si estás conforme
              o si tienes una observación.
            </p>
          )}
        </div>

        {/* Bloque de error — visible solo cuando falla el registro */}
        {hayError && (
          <div className="w-full rounded-xl px-4 py-3 text-xs border"
            style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#991b1b' }}>
            <p className="font-bold mb-1">No se pudo registrar la recepción:</p>
            <p className="font-mono break-all">{errorLog}</p>
            <p className="mt-2 text-gray-500">Puedes ver la boleta de todos modos o cancelar.</p>
          </div>
        )}

        {/* Botones — cambian según si hay error */}
        {!hayError ? (
          <div className="flex gap-3 w-full mt-1">
            <button
              onClick={onCancelar}
              disabled={cargando}
              className="flex-1 py-2.5 rounded-xl text-sm font-semibold border transition"
              style={{ borderColor: '#e5e7eb', color: GRIS }}
            >
              Cancelar
            </button>
            <button
              onClick={onConfirmar}
              disabled={cargando}
              className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white transition active:scale-95 disabled:opacity-60"
              style={{ background: ROJO }}
            >
              {cargando ? 'Registrando…' : 'Confirmo la recepción'}
            </button>
          </div>
        ) : (
          <div className="flex gap-3 w-full">
            <button
              onClick={onCancelar}
              className="flex-1 py-2.5 rounded-xl text-sm font-semibold border transition"
              style={{ borderColor: '#e5e7eb', color: GRIS }}
            >
              Cancelar
            </button>
            <button
              onClick={onSaltarRegistro}
              className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white transition active:scale-95"
              style={{ background: ROJO }}
            >
              Ver sin registrar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Página principal ───────────────────────────────────────────────────────
export default function MisRemuneraciones() {
  const [periodos,            setPeriodos]   = useState([]);
  const [periodosVistos,      setPVis]       = useState(new Set());
  const [estados,             setEstados]    = useState({}); // periodo → { est, fecConforme, obs, fecObs }
  const [loading,             setLoading]    = useState(true);
  const [error,               setError]      = useState('');
  const [errorLog,            setErrorLog]   = useState(''); // error al registrar visualización
  const [periodoSeleccionado, setPeriodoSel] = useState(null);
  const [periodoConfirmar,    setConfirmar]  = useState(null); // modal 1ª vez
  const [cargandoLog,         setCargandoLog] = useState(false);
  const [anioFiltro,          setAnioFiltro] = useState('todos');
  const [porRevisar,          setPorRevisar] = useState([]); // períodos que piden conformidad

  const cargar = useCallback(() => {
    setLoading(true);
    Promise.all([
      getPeriodos(36),
      getBoletasVistas().catch(() => ({ data: { data: [] } })),
      getBoletasPendientes().catch(() => ({ data: { data: { periodos: [] } } })),
    ])
      .then(([resPeriodos, resVistas, resPend]) => {
        setPorRevisar((resPend.data.data?.periodos ?? []).map((x) => x.periodo));
        setPeriodos(resPeriodos.data.data ?? []);
        const filasVistas = resVistas.data.data ?? [];
        setPVis(new Set(filasVistas.map((v) => v.periodo)));
        setEstados(Object.fromEntries(filasVistas.map((v) => [v.periodo, {
          est: v.ind_firma_conforme === 'S' ? 'CONFORME' : (v.est_entrega === 'OBSERVADA' ? 'OBSERVADA' : 'ENTREGADA'),
          fecConforme: v.fec_firma_conforme ?? null, obs: v.obs_trabajador ?? null, fecObs: v.fec_observacion ?? null,
        }])));
      })
      .catch(() => setError('No se pudieron cargar los períodos de boletas.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { cargar(); }, [cargar]);

  // Abrir un período: ya recibida → directo; primera vez → acuse de recepción
  const abrirPeriodo = (clave) => {
    if (periodosVistos.has(clave)) {
      setPeriodoSel(clave);
    } else {
      setConfirmar(clave);
    }
  };

  // Confirmó la recepción → registrar visualización y abrir la boleta
  const confirmarPrimeraVez = async () => {
    setCargandoLog(true);
    setErrorLog('');
    try {
      await registrarVisBoleta({ periodo: periodoConfirmar });
      setPVis((prev) => new Set([...prev, periodoConfirmar]));
      setEstados((prev) => ({ ...prev, [periodoConfirmar]: prev[periodoConfirmar] ?? { est: 'ENTREGADA' } }));
      setPeriodoSel(periodoConfirmar);
      setConfirmar(null);
    } catch (err) {
      console.error('[boleta-vis] Error al registrar:', err?.response?.data ?? err.message);
      setErrorLog(err?.response?.data?.message ?? 'No se pudo registrar. Verifica que el SP esté instalado.');
    } finally {
      setCargandoLog(false);
    }
  };

  // Abrir boleta sin registrar (cuando el registro falla y el usuario quiere continuar)
  const abrirSinRegistrar = () => {
    setPeriodoSel(periodoConfirmar);
    setConfirmar(null);
    setErrorLog('');
  };

  // Pendientes de conformidad (se actualiza al dar conformidad u observar)
  const pendientes = porRevisar.filter((p) => !['CONFORME', 'OBSERVADA'].includes(estados[p]?.est));

  // Años únicos ordenados de más reciente a más antiguo
  const años = [...new Set(periodos.map((p) => String(p.ANO_PROCESO)))].sort((a, b) => b - a);

  const periodosFiltrados = anioFiltro === 'todos'
    ? periodos
    : periodos.filter((p) => String(p.ANO_PROCESO) === anioFiltro);

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-5">

      {/* Encabezado */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Mis Remuneraciones</h1>
        <p className="text-sm mt-0.5" style={{ color: GRIS }}>
          Selecciona un período para ver tu boleta de pago
        </p>
      </div>

      {loading && <SkeletonPeriodos />}

      {error && !loading && (
        <div className="bg-white rounded-2xl border border-red-100 p-8 text-center">
          <p className="text-red-500 font-medium mb-3">{error}</p>
          <button onClick={cargar} className="text-sm font-semibold underline" style={{ color: ROJO }}>Reintentar</button>
        </div>
      )}

      {!loading && !error && periodos.length === 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center text-gray-400">
          No se encontraron boletas disponibles.
        </div>
      )}

      {!loading && !error && periodos.length > 0 && (
        <>
          {pendientes.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border px-4 py-3"
              style={{ background: '#fffbeb', borderColor: '#fcd34d' }}>
              <p className="flex-1 text-sm" style={{ color: '#92400e' }}>
                <b>{pendientes.length === 1 ? 'Tienes 1 boleta pendiente' : `Tienes ${pendientes.length} boletas pendientes`} de conformidad:</b>{' '}
                {pendientes.map((p) => periodoLabel(p.slice(0, 4), p.slice(4, 6))).join(', ')}. Ábrela, revisa los montos e indica si estás conforme.
              </p>
              <button type="button" onClick={() => abrirPeriodo(pendientes[0])}
                className="px-4 py-2 rounded-xl text-sm font-bold text-white active:scale-95" style={{ background: '#d97706' }}>
                Revisar
              </button>
            </div>
          )}
          {/* ── Filtro por año ── */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setAnioFiltro('todos')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
              style={anioFiltro === 'todos'
                ? { background: ROJO, color: '#fff' }
                : { background: '#f3f4f6', color: GRIS }}
            >
              Todos
            </button>
            {años.map((anio) => {
              const col = colorDeAnio(anio, años);
              const activo = anioFiltro === anio;
              return (
                <button
                  key={anio}
                  onClick={() => setAnioFiltro(anio)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all border"
                  style={activo
                    ? { background: col.badge, color: '#fff', borderColor: col.badge }
                    : { background: col.bg, color: col.texto, borderColor: col.border }}
                >
                  {anio}
                </button>
              );
            })}
          </div>

          {/* ── Leyenda de colores ── */}
          {anioFiltro === 'todos' && años.length > 1 && (
            <div className="flex items-center gap-3 flex-wrap">
              {años.map((anio) => {
                const col = colorDeAnio(anio, años);
                return (
                  <div key={anio} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: col.badge }} />
                    <span className="text-xs font-medium" style={{ color: GRIS }}>{anio}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Grilla de períodos ── */}
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {periodosFiltrados.map((p) => {
              const clave  = p.periodo_clave ?? (String(p.ANO_PROCESO) + String(p.MES_PROCESO).padStart(2, '0'));
              const anio   = String(p.ANO_PROCESO);
              const mes    = p.MES_PROCESO;
              const col    = colorDeAnio(anio, años);
              const vista  = periodosVistos.has(clave);
              const est    = vista ? (estados[clave]?.est ?? 'ENTREGADA') : null;
              const marca  = ESTADO_TARJETA[est] ?? null;
              return (
                <button
                  key={clave}
                  onClick={() => abrirPeriodo(clave)}
                  className="group rounded-xl border p-3 text-left active:scale-95 transition-all hover:shadow-md relative"
                  style={{ background: col.bg, borderColor: marca ? marca.borde : col.border }}
                >
                  {/* Indicador "Vista" */}
                  {vista && (
                    <span
                      className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center"
                      title="Ya visualizada"
                      style={{ background: '#dcfce7' }}
                    >
                      <svg className="w-2.5 h-2.5" fill="none" stroke="#16a34a" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                      </svg>
                    </span>
                  )}

                  {/* Año badge */}
                  <span
                    className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded-md mb-1.5"
                    style={{ background: col.badge, color: '#fff' }}
                  >
                    {anio}
                  </span>

                  {/* Nombre completo del mes */}
                  <p className="text-xs font-bold leading-tight" style={{ color: col.texto }}>
                    {nombreMes(mes)}
                  </p>

                  {/* Estado */}
                  <div className="mt-2 flex items-center gap-1" style={{ color: marca ? marca.color : col.texto }}>
                    {vista ? (
                      <>
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                            d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                        <span className="text-[10px] font-semibold">{marca.texto}</span>
                      </>
                    ) : (
                      <>
                        <svg className="w-3 h-3 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <span className="text-[10px] font-semibold opacity-70">Ver boleta</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Modal confirmación primera vez */}
      {periodoConfirmar && !periodoSeleccionado && (
        <ModalPrimeraVez
          periodo={periodoConfirmar}
          cargando={cargandoLog}
          errorLog={errorLog}
          onConfirmar={confirmarPrimeraVez}
          onCancelar={() => { setConfirmar(null); setErrorLog(''); }}
          onSaltarRegistro={abrirSinRegistrar}
        />
      )}

      {/* Modal boleta (pasa la boleta al callback de log via prop) */}
      {periodoSeleccionado && (
        <ModalBoleta
          periodo={periodoSeleccionado}
          onClose={() => setPeriodoSel(null)}
          revision={periodosVistos.has(periodoSeleccionado) ? (estados[periodoSeleccionado] ?? { est: 'ENTREGADA' }) : null}
          onCambio={(p, cambio) => setEstados((prev) => ({ ...prev, [p]: { ...prev[p], ...cambio } }))}
        />
      )}
    </div>
  );
}
