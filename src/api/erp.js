import api from './axios';

export const getDashboard        = ()                   => api.get('/erp/dashboard');
export const getTrabajador       = ()                   => api.get('/erp/trabajador');
export const getPeriodos         = (limite = 18)        => api.get('/erp/periodos',  { params: { limite } });
export const getBoleta           = (periodo)            => api.get('/erp/boleta',    { params: { periodo } });

// Vacaciones procesadas por RRHH (PLA_VACACIONES_MES_CAB)
export const getVacaciones       = ()                   => api.get('/erp/vacaciones');

// Vacaciones acumuladas en TODAS las empresas del corporativo (multi-empresa)
export const getVacacionesConsolidado = ()              => api.get('/erp/vacaciones-consolidado');
export const aprobarVac          = (codCorrVac, data)   => api.patch(`/erp/vacaciones/${codCorrVac}/aprobar`, data);
export const cancelarVac         = (codCorrVac)         => api.patch(`/erp/vacaciones/${codCorrVac}/cancelar`);

// Solicitudes intranet (PLA_SOL_VACACIONES)
export const getSolicitudesVac   = ()                   => api.get('/erp/solicitudes-vac');
export const crearSolicitudVac   = (data)               => api.post('/erp/solicitudes-vac', data);
export const cancelarSolVac      = (codCorrSol)         => api.patch(`/erp/solicitudes-vac/${codCorrSol}/cancelar`);

export const getHorarios         = (mes)                => api.get('/erp/horarios',  { params: { mes } });

// Configuración de vacaciones del trabajador (habilitado + límite anual)
export const getConfigVac        = ()                   => api.get('/erp/config-vac');

// Registro de visualización de boletas (1 registro por boleta/mes)
export const getBoletasVistas    = ()                   => api.get('/erp/boletas-vistas');
export const registrarVisBoleta  = (data)               => api.post('/erp/boletas-vistas', data);
// Conformidad del trabajador con su boleta (periodo AAAAMM ya visto)
export const confirmarBoleta    = (periodo)            => api.post('/erp/boletas-vistas/conformidad', { periodo });
// Observación del trabajador (no está conforme) → EST_ENTREGA = 'OBSERVADA'
export const observarBoleta     = (periodo, observacion) => api.post('/erp/boletas-vistas/observacion', { periodo, observacion });
// Boletas pendientes de conformidad (aviso en Inicio y contador del menú)
export const getBoletasPendientes = ()                 => api.get('/erp/boletas-pendientes');

// Avisa a Inicio y al menú que cambió el estado de una boleta (para refrescar el contador)
export const EVENTO_BOLETAS = 'intranet:boletas-cambio';
export const avisarCambioBoletas = () => window.dispatchEvent(new Event(EVENTO_BOLETAS));
