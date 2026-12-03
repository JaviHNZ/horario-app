import { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import TrabajadoresView from "./TrabajadoresView";
import FacturasView from "./FacturasView";
import FacturaDetalleView from "./FacturaDetalleView";
import BackupView from "./BackupView";
import "./App.css";

const API_BASE = "http://localhost:3000/api";

const normalizarActivo = (valor) => valor === true || valor === 1;

const MINUTOS_POR_HORA = 60;

// Convierte minutos (valor almacenado en MySQL) a un texto editable en horas.
const minutosAHorasInput = (minutos) => {
  if (minutos === null || minutos === undefined || minutos === "") {
    return "";
  }

  const total = Number(minutos);

  if (!Number.isFinite(total) || total <= 0) {
    return "";
  }

  const horas = Math.round((total / MINUTOS_POR_HORA) * 100) / 100;

  return Number.isInteger(horas)
    ? String(horas)
    : horas.toFixed(2).replace(/0+$/, "").replace(/\.$/, "").replace(".", ",");
};

// Convierte horas escritas por el usuario (coma o punto) a minutos enteros.
// Devuelve { minutos: null } si el campo está vacío y { error } si no es válido.
const parsearHorasAMinutos = (texto) => {
  const limpio = String(texto ?? "").trim().replace(",", ".");

  if (!limpio) {
    return { minutos: null };
  }

  if (!/^\d+(?:\.\d+)?$/.test(limpio)) {
    return {
      error:
        "Introduce una duración válida en horas (por ejemplo: 4 o 1,5).",
    };
  }

  const horas = Number(limpio);

  if (!Number.isFinite(horas) || horas <= 0) {
    return {
      error: "La duración habitual debe ser mayor que cero.",
    };
  }

  const minutos = Math.round(horas * MINUTOS_POR_HORA);

  if (minutos <= 0) {
    return {
      error: "La duración habitual debe ser mayor que cero.",
    };
  }

  return { minutos };
};

// Texto que se muestra en el listado de casas, siempre en horas.
const formatearDuracionHoras = (minutos) => {
  if (minutos === null || minutos === undefined || minutos === "") {
    return "Sin duración";
  }

  const total = Number(minutos);

  if (!Number.isFinite(total) || total <= 0) {
    return "Sin duración";
  }

  // Duraciones inferiores a una hora se muestran en minutos para no perder claridad.
  if (total < MINUTOS_POR_HORA) {
    return `${Math.round(total)} min`;
  }

  return `${minutosAHorasInput(total)} h`;
};

// Duración trabajada en formato legible (horas y minutos).
const formatearMinutosTrabajados = (minutos) => {
  const total = Number(minutos) || 0;

  if (total <= 0) {
    return "0 min";
  }

  const horas = Math.floor(total / MINUTOS_POR_HORA);
  const resto = total % MINUTOS_POR_HORA;

  if (horas === 0) {
    return `${resto} min`;
  }

  if (resto === 0) {
    return `${horas} h`;
  }

  return `${horas} h ${resto} min`;
};

// Tipos de punto de servicio admitidos por el backend.
const TIPOS_SERVICIO = [
  { valor: "vivienda", etiqueta: "Vivienda" },
  { valor: "escalera", etiqueta: "Escalera" },
  { valor: "empresa", etiqueta: "Empresa" },
  { valor: "piscina", etiqueta: "Piscina" },
  { valor: "local", etiqueta: "Local" },
  { valor: "otro", etiqueta: "Otro" },
];

const CASA_FORM_VACIA = {
  nombre: "",
  nombre_cliente: "",
  apellidos_cliente: "",
  direccion: "",
  contacto: "",
  codigo_postal: "",
  poblacion: "",
  tipo: "",
  frecuencia_texto: "",
  visitas_por_periodo: "",
  periodo_dias: "",
  precio_hora: "",
  duracion_minutos: "",
  emite_factura: false,
  observaciones: "",
};

const TRABAJADOR_FORM_VACIO = {
  nombre: "",
  apellidos: "",
  codigo: "",
  contacto: "",
  direccion: "",
  poblacion: "",
};

const nombreCompletoTrabajador = (trabajador) =>
  [trabajador.nombre, trabajador.apellidos].filter(Boolean).join(" ");

// Convierte una casa de la API al formulario editable (duración en horas).
const casaAFormulario = (casa) => {
  const formulario = { ...CASA_FORM_VACIA };

  for (const campo of Object.keys(CASA_FORM_VACIA)) {
    if (casa[campo] !== null && casa[campo] !== undefined) {
      formulario[campo] = casa[campo];
    }
  }

  formulario.duracion_minutos = minutosAHorasInput(casa.duracion_minutos);
  formulario.emite_factura = normalizarActivo(casa.emite_factura);

  return formulario;
};

const formatearFecha = (fecha) => {
  if (!fecha) {
    return "";
  }

  return new Date(fecha).toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
};

const aISOlocal = (fechaObj) =>
  `${fechaObj.getFullYear()}-${String(fechaObj.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(fechaObj.getDate()).padStart(2, "0")}`;

// Lunes de la semana a la que pertenece una fecha (YYYY-MM-DD).
const obtenerLunes = (fechaISO) => {
  const fecha = new Date(`${fechaISO}T00:00:00`);
  const diaSemana = fecha.getDay();
  const desplazamiento = diaSemana === 0 ? -6 : 1 - diaSemana;

  fecha.setDate(fecha.getDate() + desplazamiento);

  return aISOlocal(fecha);
};

// Rango de fechas (desde/hasta) para el perfil de un trabajador.
const rangoPeriodoPerfil = (periodo, fechaISO, mesISO) => {
  if (periodo === "dia") {
    return { desde: fechaISO, hasta: fechaISO };
  }

  if (periodo === "semana") {
    const desde = obtenerLunes(fechaISO);
    const hastaObj = new Date(`${desde}T00:00:00`);

    hastaObj.setDate(hastaObj.getDate() + 6);

    return { desde, hasta: aISOlocal(hastaObj) };
  }

  const [anio, mes] = mesISO.split("-").map(Number);
  const ultimoDia = new Date(anio, mes, 0).getDate();

  return {
    desde: `${mesISO}-01`,
    hasta: `${mesISO}-${String(ultimoDia).padStart(2, "0")}`,
  };
};

const ETIQUETAS_PERIODO = {
  dia: "Día",
  semana: "Semana",
  mes: "Mes",
};

const ETIQUETAS_HORAS_PERIODO = {
  dia: "Horas del día",
  semana: "Horas de la semana",
  mes: "Horas del mes",
};

const formatearHora = (hora) => {
  if (!hora) {
    return "--:--";
  }

  return String(hora).slice(0, 5);
};

// Minutos reales entre dos horas (admite servicios que cruzan medianoche).
const minutosEntreHoras = (inicio, fin) => {
  if (!inicio || !fin) {
    return 0;
  }

  const [h1, m1] = String(inicio).slice(0, 5).split(":").map(Number);
  const [h2, m2] = String(fin).slice(0, 5).split(":").map(Number);

  let minutos = h2 * 60 + m2 - (h1 * 60 + m1);

  if (minutos < 0) {
    minutos += 1440;
  }

  return Math.max(0, minutos);
};

// Reparte los minutos de un servicio entre sus trabajadores igual que el
// backend: minutos enteros y el resto a los primeros ids (orden ascendente).
// Así la suma de las horas individuales coincide con las de la casa.
const repartirMinutos = (minutos, numeroTrabajadores) => {
  const total = Math.trunc(Number(minutos));
  const trabajadores = Math.trunc(Number(numeroTrabajadores));

  if (!Number.isFinite(total) || total <= 0 || trabajadores <= 0) {
    return [];
  }

  const base = Math.floor(total / trabajadores);
  const resto = total % trabajadores;

  return Array.from(
    { length: trabajadores },
    (_, indice) => base + (indice < resto ? 1 : 0),
  );
};

// Texto de las horas de cada trabajador en un servicio. Si el reparto no es
// exacto se muestra el rango (por ejemplo, 33 – 34 min).
const formatearHorasPorTrabajador = (minutos, numeroTrabajadores) => {
  const partes = repartirMinutos(minutos, numeroTrabajadores);

  if (partes.length === 0) {
    return "Sin asignar";
  }

  const minimo = Math.min(...partes);
  const maximo = Math.max(...partes);

  if (minimo === maximo) {
    return formatearMinutosTrabajados(minimo);
  }

  return `${formatearMinutosTrabajados(minimo)} – ${formatearMinutosTrabajados(
    maximo,
  )}`;
};

// Minutos de la casa en un servicio del editor. La duración registrada en la
// casa manda (trabajo total, no depende de los trabajadores); si la casa no
// tiene duración, se usa el horario como respaldo.
const minutosBaseEdicion = (servicio) => {
  const base = Number(servicio.duracion_casa_minutos);

  if (Number.isFinite(base) && base > 0) {
    return base;
  }

  return minutosEntreHoras(servicio.hora_inicio, servicio.hora_fin);
};

// Suma minutos a una hora HH:MM y devuelve HH:MM (con vuelta de día).
const sumarMinutosAHora = (hora, minutos) => {
  if (!hora) {
    return "";
  }

  const [h, m] = String(hora).slice(0, 5).split(":").map(Number);
  const total = ((h * 60 + m + Number(minutos)) % 1440 + 1440) % 1440;

  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(
    total % 60,
  ).padStart(2, "0")}`;
};

// Duración en horas decimales para el input del editor (1.5 = 1 h 30 min).
const minutosAHorasDecimal = (minutos) => {
  const total = Number(minutos);

  if (!Number.isFinite(total) || total <= 0) {
    return "";
  }

  return String(Math.round((total / 60) * 100) / 100);
};

// Fila vacía que siempre aparece al final de la revisión para añadir una casa
// que la IA no haya detectado.
const crearServicioManualVacio = () => ({
  casa: { nombre: "", encontrada: false, datos: null },
  hora_inicio: "",
  hora_fin: "",
  trabajadores: [],
});

const servicioManualTieneDatos = (servicio) =>
  Boolean(
    servicio.casa?.datos ||
      servicio.hora_inicio ||
      servicio.hora_fin ||
      servicio.trabajadores.length > 0,
  );

const servicioManualCompleto = (servicio) =>
  Boolean(
    servicio.casa?.encontrada &&
      servicio.casa?.datos &&
      servicio.hora_inicio &&
      servicio.hora_fin &&
      servicio.trabajadores.length > 0 &&
      servicio.trabajadores.every(
        (trabajador) => trabajador.encontrado && trabajador.trabajador,
      ),
  );

function HorariosView() {
  const location = useLocation();

  // La sección se deduce de la URL. Al mantener esta vista montada para las
  // tres rutas, el estado del análisis y de la revisión no se pierde al
  // navegar entre Horarios, Gestión e Historial.
  const seccion =
    location.pathname === "/gestion"
      ? "gestion"
      : location.pathname === "/historial"
        ? "historial"
        : "horarios";

  const [imagen, setImagen] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");

  // Pestaña activa de la sección de horarios: "analizar" o "revisar".
  // Es solo estado de interfaz: cambiar de pestaña no vuelve a llamar a Gemini.
  const [pestanaHorario, setPestanaHorario] = useState("analizar");

  const [casas, setCasas] = useState([]);
  const [trabajadores, setTrabajadores] = useState([]);
  const [cargandoDatos, setCargandoDatos] = useState(true);

  const [editandoIndex, setEditandoIndex] = useState(null);

  // Índice del servicio cuya casa se está creando desde la revisión.
  const [casaCreandoIndex, setCasaCreandoIndex] = useState(null);

  // Fila manual siempre disponible al final de la revisión.
  const [servicioManual, setServicioManual] = useState(
    crearServicioManualVacio,
  );

  // Alta manual de una casa desde la revisión (nombre escrito a mano).
  const [casaManualIndex, setCasaManualIndex] = useState(null);
  const [nombreCasaManual, setNombreCasaManual] = useState("");
  const [creandoCasaManual, setCreandoCasaManual] = useState(false);
  const [errorCasaManual, setErrorCasaManual] = useState("");

  // Permite limpiar el input de archivo para poder elegir la misma foto otra vez.
  const inputImagenRef = useRef(null);

  const [fecha, setFecha] = useState(new Date().toISOString().split("T")[0]);

  const [guardando, setGuardando] = useState(false);

  // =========================================
  // GESTIÓN DE CASAS Y TRABAJADORES
  // =========================================

  // Pestaña secundaria de Gestión: "casas" o "trabajadores".
  const [pestanaGestion, setPestanaGestion] = useState("casas");

  const [nuevoTrabajador, setNuevoTrabajador] = useState({
    ...TRABAJADOR_FORM_VACIO,
  });

  const [nuevaCasa, setNuevaCasa] = useState({ ...CASA_FORM_VACIA });

  const [trabajadorEditando, setTrabajadorEditando] = useState(null);
  const [casaEditando, setCasaEditando] = useState(null);

  const [guardandoTrabajador, setGuardandoTrabajador] = useState(false);
  const [guardandoCasa, setGuardandoCasa] = useState(false);
  const [errorDuracionCasa, setErrorDuracionCasa] = useState("");

  const [busquedaCasa, setBusquedaCasa] = useState("");
  const [soloPendientes, setSoloPendientes] = useState(false);
  const [busquedaTrabajador, setBusquedaTrabajador] = useState("");

  // Resumen de horas trabajadas por fecha (se muestra en Gestión > Trabajadores).
  const [fechaResumen, setFechaResumen] = useState(aISOlocal(new Date()));
  const [resumenTrabajadores, setResumenTrabajadores] = useState([]);
  const [cargandoResumen, setCargandoResumen] = useState(false);
  const [errorResumen, setErrorResumen] = useState("");

  // Perfil de trabajador: se abre al pulsar sobre un trabajador.
  const [trabajadorPerfil, setTrabajadorPerfil] = useState(null);
  const [periodoPerfil, setPeriodoPerfil] = useState("dia");
  const [fechaPerfil, setFechaPerfil] = useState(aISOlocal(new Date()));
  const [mesPerfil, setMesPerfil] = useState(
    aISOlocal(new Date()).slice(0, 7),
  );
  const [perfilTrabajador, setPerfilTrabajador] = useState(null);
  const [cargandoPerfil, setCargandoPerfil] = useState(false);
  const [errorPerfil, setErrorPerfil] = useState("");

  // Perfil de casa: se abre al pulsar sobre el nombre de una casa.
  const [casaPerfil, setCasaPerfil] = useState(null);
  const [periodoPerfilCasa, setPeriodoPerfilCasa] = useState("mes");
  const [fechaPerfilCasa, setFechaPerfilCasa] = useState(aISOlocal(new Date()));
  const [mesPerfilCasa, setMesPerfilCasa] = useState(
    aISOlocal(new Date()).slice(0, 7),
  );
  const [perfilCasa, setPerfilCasa] = useState(null);
  const [cargandoPerfilCasa, setCargandoPerfilCasa] = useState(false);
  const [errorPerfilCasa, setErrorPerfilCasa] = useState("");

  const [historial, setHistorial] = useState([]);
  const [diaHistorial, setDiaHistorial] = useState(null);
  const [serviciosHistorial, setServiciosHistorial] = useState([]);
  const [cargandoHistorial, setCargandoHistorial] = useState(false);
  const [eliminandoDiaId, setEliminandoDiaId] = useState(null);
  const [recargaResumen, setRecargaResumen] = useState(0);

  // Edición completa de un día del historial.
  const [editandoDiaHistorial, setEditandoDiaHistorial] = useState(null);
  const [fechaEdicionHistorial, setFechaEdicionHistorial] = useState("");
  const [serviciosEdicionHistorial, setServiciosEdicionHistorial] = useState(
    [],
  );
  const [guardandoDiaHistorial, setGuardandoDiaHistorial] = useState(false);
  const [errorEdicionHistorial, setErrorEdicionHistorial] = useState("");
  const [mensajeEdicionHistorial, setMensajeEdicionHistorial] = useState("");

  const casasActivas = useMemo(
    () => casas.filter((casa) => normalizarActivo(casa.activo)),
    [casas],
  );

  const trabajadoresActivos = useMemo(
    () =>
      trabajadores.filter((trabajador) => normalizarActivo(trabajador.activo)),
    [trabajadores],
  );

  const casasFiltradas = useMemo(() => {
    const termino = busquedaCasa.trim().toLowerCase();

    return casas.filter((casa) => {
      if (soloPendientes && !normalizarActivo(casa.datos_pendientes)) {
        return false;
      }

      if (!termino) {
        return true;
      }

      return [
        casa.nombre,
        casa.nombre_cliente,
        casa.apellidos_cliente,
        casa.direccion,
        casa.poblacion,
      ]
        .filter(Boolean)
        .some((valor) => String(valor).toLowerCase().includes(termino));
    });
  }, [casas, busquedaCasa, soloPendientes]);

  const casasPendientes = useMemo(
    () => casas.filter((casa) => normalizarActivo(casa.datos_pendientes)).length,
    [casas],
  );

  const trabajadoresFiltrados = useMemo(() => {
    const termino = busquedaTrabajador.trim().toLowerCase();

    if (!termino) {
      return trabajadores;
    }

    return trabajadores.filter((trabajador) =>
      [trabajador.nombre, trabajador.apellidos, trabajador.codigo]
        .filter(Boolean)
        .some((valor) => String(valor).toLowerCase().includes(termino)),
    );
  }, [trabajadores, busquedaTrabajador]);

  const trabajadoresPendientes = useMemo(
    () =>
      trabajadores.filter((trabajador) =>
        normalizarActivo(trabajador.datos_pendientes),
      ).length,
    [trabajadores],
  );

  const totalMinutosResumen = useMemo(
    () =>
      resumenTrabajadores.reduce(
        (total, trabajador) =>
          total + (Number(trabajador.minutos_trabajados) || 0),
        0,
      ),
    [resumenTrabajadores],
  );

  const rangoPerfilActual = useMemo(
    () => rangoPeriodoPerfil(periodoPerfil, fechaPerfil, mesPerfil),
    [periodoPerfil, fechaPerfil, mesPerfil],
  );

  const rangoPerfilCasaActual = useMemo(
    () => rangoPeriodoPerfil(periodoPerfilCasa, fechaPerfilCasa, mesPerfilCasa),
    [periodoPerfilCasa, fechaPerfilCasa, mesPerfilCasa],
  );

  const casasPerfil = useMemo(() => {
    if (!perfilTrabajador) {
      return [];
    }

    const casasUnicas = new Map();

    for (const servicio of perfilTrabajador.servicios) {
      casasUnicas.set(servicio.casa_id, servicio.casa);
    }

    return [...casasUnicas.values()];
  }, [perfilTrabajador]);

  // URL temporal para la vista previa de la imagen seleccionada. Se libera
  // cuando cambia la imagen o se desmonta la vista para no acumular memoria.
  const vistaPrevia = useMemo(
    () => (imagen ? URL.createObjectURL(imagen) : ""),
    [imagen],
  );

  useEffect(() => {
    if (!vistaPrevia) {
      return undefined;
    }

    return () => URL.revokeObjectURL(vistaPrevia);
  }, [vistaPrevia]);

  // =========================================
  // CARGAR CASAS Y TRABAJADORES
  // =========================================

  const cargarDatos = async () => {
    try {
      setCargandoDatos(true);

      const [respuestaCasas, respuestaTrabajadores] = await Promise.all([
        fetch(`${API_BASE}/casas`),
        fetch(`${API_BASE}/trabajadores`),
      ]);

      const datosCasas = await respuestaCasas.json();
      const datosTrabajadores = await respuestaTrabajadores.json();

      if (!respuestaCasas.ok || !datosCasas.ok) {
        throw new Error("Error cargando casas");
      }

      if (!respuestaTrabajadores.ok || !datosTrabajadores.ok) {
        throw new Error("Error cargando trabajadores");
      }

      setCasas(datosCasas.casas || []);
      setTrabajadores(datosTrabajadores.trabajadores || []);
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setCargandoDatos(false);
    }
  };

  const cargarHistorial = async () => {
    try {
      setCargandoHistorial(true);

      const respuesta = await fetch(`${API_BASE}/horarios/historial`);
      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error cargando historial");
      }

      setHistorial(datos.dias || []);
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setCargandoHistorial(false);
    }
  };

  useEffect(() => {
    Promise.resolve().then(() => {
      cargarDatos();
      cargarHistorial();
    });
  }, []);

  useEffect(() => {
    let activo = true;

    const cargarResumen = async () => {
      try {
        setCargandoResumen(true);
        setErrorResumen("");

        const respuesta = await fetch(
          `${API_BASE}/trabajadores/resumen-diario?fecha=${fechaResumen}`,
        );
        const datos = await respuesta.json();

        if (!activo) {
          return;
        }

        if (!respuesta.ok || !datos.ok) {
          throw new Error(datos.error || "Error cargando el resumen de horas");
        }

        setResumenTrabajadores(datos.trabajadores || []);
      } catch (error) {
        if (!activo) {
          return;
        }

        console.error(error);
        setErrorResumen(error.message);
        setResumenTrabajadores([]);
      } finally {
        if (activo) {
          setCargandoResumen(false);
        }
      }
    };

    Promise.resolve().then(cargarResumen);

    return () => {
      activo = false;
    };
  }, [fechaResumen, recargaResumen]);

  const cambiarFechaResumen = (desplazamiento) => {
    const nueva = new Date(`${fechaResumen}T00:00:00`);
    nueva.setDate(nueva.getDate() + desplazamiento);
    setFechaResumen(aISOlocal(nueva));
  };

  // =========================================
  // PERFIL DE TRABAJADOR
  // =========================================

  const abrirPerfilTrabajador = (trabajador) => {
    const hoy = new Date();

    setTrabajadorPerfil(trabajador);
    setPeriodoPerfil("dia");
    setFechaPerfil(aISOlocal(hoy));
    setMesPerfil(aISOlocal(hoy).slice(0, 7));
    setPerfilTrabajador(null);
    setErrorPerfil("");
  };

  const cerrarPerfilTrabajador = () => {
    setTrabajadorPerfil(null);
    setPerfilTrabajador(null);
    setErrorPerfil("");
  };

  useEffect(() => {
    if (!trabajadorPerfil) {
      return undefined;
    }

    let activo = true;

    const { desde, hasta } = rangoPeriodoPerfil(
      periodoPerfil,
      fechaPerfil,
      mesPerfil,
    );

    const cargarPerfil = async () => {
      try {
        setCargandoPerfil(true);
        setErrorPerfil("");

        const respuesta = await fetch(
          `${API_BASE}/trabajadores/${trabajadorPerfil.id}/perfil?desde=${desde}&hasta=${hasta}`,
        );
        const datos = await respuesta.json();

        if (!activo) {
          return;
        }

        if (!respuesta.ok || !datos.ok) {
          throw new Error(datos.error || "Error cargando el perfil");
        }

        setPerfilTrabajador(datos);
      } catch (error) {
        if (!activo) {
          return;
        }

        console.error(error);
        setErrorPerfil(error.message);
        setPerfilTrabajador(null);
      } finally {
        if (activo) {
          setCargandoPerfil(false);
        }
      }
    };

    Promise.resolve().then(cargarPerfil);

    return () => {
      activo = false;
    };
  }, [trabajadorPerfil, periodoPerfil, fechaPerfil, mesPerfil]);

  // =========================================
  // PERFIL DE CASA
  // =========================================

  const abrirPerfilCasa = (casa) => {
    const hoy = new Date();

    setCasaPerfil(casa);
    setPeriodoPerfilCasa("mes");
    setFechaPerfilCasa(aISOlocal(hoy));
    setMesPerfilCasa(aISOlocal(hoy).slice(0, 7));
    setPerfilCasa(null);
    setErrorPerfilCasa("");
  };

  const cerrarPerfilCasa = () => {
    setCasaPerfil(null);
    setPerfilCasa(null);
    setErrorPerfilCasa("");
  };

  useEffect(() => {
    if (!casaPerfil) {
      return undefined;
    }

    let activo = true;

    const { desde, hasta } = rangoPeriodoPerfil(
      periodoPerfilCasa,
      fechaPerfilCasa,
      mesPerfilCasa,
    );

    const cargarPerfil = async () => {
      try {
        setCargandoPerfilCasa(true);
        setErrorPerfilCasa("");

        const respuesta = await fetch(
          `${API_BASE}/casas/${casaPerfil.id}/perfil?desde=${desde}&hasta=${hasta}`,
        );
        const datos = await respuesta.json();

        if (!activo) {
          return;
        }

        if (!respuesta.ok || !datos.ok) {
          throw new Error(datos.error || "Error cargando el perfil de la casa");
        }

        setPerfilCasa(datos);
      } catch (error) {
        if (!activo) {
          return;
        }

        console.error(error);
        setErrorPerfilCasa(error.message);
        setPerfilCasa(null);
      } finally {
        if (activo) {
          setCargandoPerfilCasa(false);
        }
      }
    };

    Promise.resolve().then(cargarPerfil);

    return () => {
      activo = false;
    };
  }, [casaPerfil, periodoPerfilCasa, fechaPerfilCasa, mesPerfilCasa]);

  const abrirDiaHistorial = async (diaId) => {
    try {
      setCargandoHistorial(true);
      setError("");

      const respuesta = await fetch(`${API_BASE}/horarios/historial/${diaId}`);
      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error cargando el día del historial");
      }

      setDiaHistorial(datos.dia);
      setServiciosHistorial(datos.servicios || []);
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setCargandoHistorial(false);
    }
  };

  const eliminarDiaHistorial = async (dia) => {
    const confirmado = window.confirm(
      `¿Eliminar el día ${formatearFecha(dia.fecha)}?\n\n` +
        `Se eliminarán ${dia.total_servicios} servicios y todas sus asignaciones de trabajadores. ` +
        "No se eliminarán casas ni trabajadores.",
    );

    if (!confirmado) {
      return;
    }

    setEliminandoDiaId(dia.id);
    setError("");

    try {
      const respuesta = await fetch(
        `${API_BASE}/horarios/historial/${dia.id}`,
        { method: "DELETE" },
      );
      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error eliminando el día");
      }

      if (diaHistorial?.id === dia.id) {
        setDiaHistorial(null);
        setServiciosHistorial([]);
      }

      setRecargaResumen((valor) => valor + 1);
      await cargarHistorial();
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setEliminandoDiaId(null);
    }
  };

  // =========================================
  // EDITAR UN DÍA DEL HISTORIAL
  // =========================================

  // Convierte la respuesta de la API al estado editable del formulario.
  const servicioHistorialAEdicion = (servicio, fechaDia) => ({
    id: servicio.id,
    fecha: String(servicio.fecha || fechaDia || "").slice(0, 10),
    casa_id: servicio.casa_id ? String(servicio.casa_id) : "",
    hora_inicio: formatearHora(servicio.hora_inicio),
    hora_fin: formatearHora(servicio.hora_fin),
    // Horas totales registradas en la casa (0 si no tiene): el editor las
    // usa para repartir entre los trabajadores.
    duracion_casa_minutos: Number(servicio.duracion_casa_minutos) || 0,
    trabajadores: (servicio.trabajadores || []).map((trabajador) =>
      String(trabajador.id),
    ),
    observaciones: servicio.observaciones || "",
  });

  const abrirEditorDiaHistorial = async (dia) => {
    try {
      setCargandoHistorial(true);
      setError("");
      setErrorEdicionHistorial("");
      setMensajeEdicionHistorial("");

      const respuesta = await fetch(
        `${API_BASE}/horarios/historial/${dia.id}`,
      );
      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error cargando el día del historial");
      }

      const fechaDia = String(datos.dia.fecha).slice(0, 10);

      setDiaHistorial(datos.dia);
      setServiciosHistorial(datos.servicios || []);
      setEditandoDiaHistorial(datos.dia);
      setFechaEdicionHistorial(fechaDia);
      setServiciosEdicionHistorial(
        (datos.servicios || []).map((servicio) =>
          servicioHistorialAEdicion(servicio, fechaDia),
        ),
      );
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setCargandoHistorial(false);
    }
  };

  const cerrarEditorDiaHistorial = () => {
    if (guardandoDiaHistorial) {
      return;
    }

    setEditandoDiaHistorial(null);
    setServiciosEdicionHistorial([]);
    setErrorEdicionHistorial("");
  };

  const actualizarServicioEdicionHistorial = (index, cambios) => {
    setServiciosEdicionHistorial((actuales) =>
      actuales.map((servicio, posicion) =>
        posicion === index ? { ...servicio, ...cambios } : servicio,
      ),
    );
  };

  // Cambiar la hora de inicio conserva la duración y recalcula el fin.
  const cambiarHoraInicioEdicionHistorial = (index, valor) => {
    setServiciosEdicionHistorial((actuales) =>
      actuales.map((servicio, posicion) => {
        if (posicion !== index) {
          return servicio;
        }

        const minutos = minutosEntreHoras(
          servicio.hora_inicio,
          servicio.hora_fin,
        );

        return {
          ...servicio,
          hora_inicio: valor,
          hora_fin:
            valor && minutos > 0
              ? sumarMinutosAHora(valor, minutos)
              : servicio.hora_fin,
        };
      }),
    );
  };

  const cambiarHoraFinEdicionHistorial = (index, valor) => {
    actualizarServicioEdicionHistorial(index, { hora_fin: valor });
  };

  // La duración se expresa en horas decimales y recalcula la hora de fin.
  const cambiarDuracionEdicionHistorial = (index, valor) => {
    const horas = Number(String(valor).replace(",", "."));

    if (!Number.isFinite(horas) || horas <= 0) {
      return;
    }

    setServiciosEdicionHistorial((actuales) =>
      actuales.map((servicio, posicion) => {
        if (posicion !== index || !servicio.hora_inicio) {
          return servicio;
        }

        return {
          ...servicio,
          hora_fin: sumarMinutosAHora(
            servicio.hora_inicio,
            Math.round(horas * 60),
          ),
        };
      }),
    );
  };

  const añadirServicioEdicionHistorial = () => {
    setServiciosEdicionHistorial((actuales) => [
      ...actuales,
      {
        id: null,
        fecha: fechaEdicionHistorial,
        casa_id: "",
        hora_inicio: "",
        hora_fin: "",
        duracion_casa_minutos: 0,
        trabajadores: [""],
        observaciones: "",
      },
    ]);
  };

  const eliminarServicioEdicionHistorial = (index) => {
    setServiciosEdicionHistorial((actuales) =>
      actuales.filter((servicio, posicion) => posicion !== index),
    );
  };

  const añadirTrabajadorEdicionHistorial = (index) => {
    setServiciosEdicionHistorial((actuales) =>
      actuales.map((servicio, posicion) =>
        posicion === index
          ? { ...servicio, trabajadores: [...servicio.trabajadores, ""] }
          : servicio,
      ),
    );
  };

  const cambiarTrabajadorEdicionHistorial = (
    index,
    trabajadorIndex,
    valor,
  ) => {
    setServiciosEdicionHistorial((actuales) =>
      actuales.map((servicio, posicion) => {
        if (posicion !== index) {
          return servicio;
        }

        return {
          ...servicio,
          trabajadores: servicio.trabajadores.map((trabajador, posicionT) =>
            posicionT === trabajadorIndex ? valor : trabajador,
          ),
        };
      }),
    );
  };

  const eliminarTrabajadorEdicionHistorial = (index, trabajadorIndex) => {
    setServiciosEdicionHistorial((actuales) =>
      actuales.map((servicio, posicion) =>
        posicion === index
          ? {
              ...servicio,
              trabajadores: servicio.trabajadores.filter(
                (_, posicionT) => posicionT !== trabajadorIndex,
              ),
            }
          : servicio,
      ),
    );
  };

  const cambiarFechaEdicionHistorial = (index, valor) => {
    if (index === null) {
      // Cambiar la fecha del día mueve todos los servicios que seguían
      // usando la fecha original; los que ya tenían fecha propia se respetan.
      setServiciosEdicionHistorial((actuales) =>
        actuales.map((servicio) => ({
          ...servicio,
          fecha:
            !servicio.fecha || servicio.fecha === fechaEdicionHistorial
              ? valor
              : servicio.fecha,
        })),
      );
      setFechaEdicionHistorial(valor);
      return;
    }

    actualizarServicioEdicionHistorial(index, { fecha: valor });
  };

  // Totales en vivo del editor. `minutosServicio` son las horas totales de
  // las casas (su duración registrada) y `minutosIndividuales` la suma de las
  // horas de cada trabajador (esa duración repartida entre los asignados).
  // Ambos coinciden y no cambian al añadir o quitar trabajadores.
  const totalesEdicionHistorial = useMemo(() => {
    let minutosServicio = 0;
    let minutosIndividuales = 0;
    let trabajadoresAsignados = 0;

    for (const servicio of serviciosEdicionHistorial) {
      const minutos = minutosBaseEdicion(servicio);
      const trabajadores = servicio.trabajadores.filter(Boolean).length;

      minutosServicio += minutos;
      minutosIndividuales += repartirMinutos(minutos, trabajadores).reduce(
        (total, parte) => total + parte,
        0,
      );
      trabajadoresAsignados += trabajadores;
    }

    return {
      minutosServicio,
      minutosIndividuales,
      trabajadoresAsignados,
    };
  }, [serviciosEdicionHistorial]);

  const guardarDiaEditado = async () => {
    if (guardandoDiaHistorial) {
      return;
    }

    setErrorEdicionHistorial("");
    setMensajeEdicionHistorial("");

    if (!fechaEdicionHistorial) {
      setErrorEdicionHistorial("Indica la fecha del día.");
      return;
    }

    if (serviciosEdicionHistorial.length === 0) {
      setErrorEdicionHistorial(
        "Añade al menos un servicio o elimina el día desde el historial.",
      );
      return;
    }

    for (let index = 0; index < serviciosEdicionHistorial.length; index += 1) {
      const servicio = serviciosEdicionHistorial[index];

      if (!servicio.casa_id) {
        setErrorEdicionHistorial(
          `Selecciona la casa del servicio ${index + 1}.`,
        );
        return;
      }

      if (!servicio.hora_inicio || !servicio.hora_fin) {
        setErrorEdicionHistorial(
          `Indica la hora de inicio y de fin del servicio ${index + 1}.`,
        );
        return;
      }

      if (!servicio.fecha) {
        setErrorEdicionHistorial(
          `Indica la fecha del servicio ${index + 1}.`,
        );
        return;
      }

      const trabajadores = servicio.trabajadores.filter(Boolean);

      if (trabajadores.length === 0) {
        setErrorEdicionHistorial(
          `Asigna al menos un trabajador al servicio ${index + 1}.`,
        );
        return;
      }

      if (new Set(trabajadores).size !== trabajadores.length) {
        setErrorEdicionHistorial(
          `El servicio ${index + 1} tiene un trabajador repetido.`,
        );
        return;
      }
    }

    setGuardandoDiaHistorial(true);

    try {
      const respuesta = await fetch(
        `${API_BASE}/horarios/historial/${editandoDiaHistorial.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fecha: fechaEdicionHistorial,
            servicios: serviciosEdicionHistorial.map((servicio) => ({
              id: servicio.id || undefined,
              fecha: servicio.fecha || fechaEdicionHistorial,
              casa_id: Number(servicio.casa_id),
              hora_inicio: servicio.hora_inicio,
              hora_fin: servicio.hora_fin,
              trabajadores: servicio.trabajadores
                .filter(Boolean)
                .map(Number),
              observaciones: servicio.observaciones.trim() || null,
            })),
          }),
        },
      );

      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error guardando el día");
      }

      setMensajeEdicionHistorial(
        "Día actualizado correctamente. Totales recalculados.",
      );
      setEditandoDiaHistorial(null);
      setServiciosEdicionHistorial([]);
      setRecargaResumen((valor) => valor + 1);
      await cargarHistorial();

      if (!datos.dia_origen_eliminado) {
        await abrirDiaHistorial(datos.dia_id);
      } else {
        setDiaHistorial(null);
        setServiciosHistorial([]);
      }
    } catch (error) {
      console.error(error);
      setErrorEdicionHistorial(error.message);
    } finally {
      setGuardandoDiaHistorial(false);
    }
  };

  // =========================================
  // CREAR TRABAJADOR
  // =========================================

  const construirPayloadTrabajador = (formulario) => ({
    nombre: formulario.nombre.trim(),
    apellidos: formulario.apellidos.trim() || null,
    codigo: formulario.codigo.trim().toUpperCase(),
    contacto: formulario.contacto.trim() || null,
    direccion: formulario.direccion.trim() || null,
    poblacion: formulario.poblacion.trim() || null,
  });

  const cambiarCampoTrabajador = (campo, valor) => {
    if (trabajadorEditando) {
      setTrabajadorEditando({ ...trabajadorEditando, [campo]: valor });
    } else {
      setNuevoTrabajador({ ...nuevoTrabajador, [campo]: valor });
    }
  };

  const crearTrabajador = async (event) => {
    event.preventDefault();

    if (!nuevoTrabajador.nombre.trim() || !nuevoTrabajador.codigo.trim()) {
      setError("Escribe el nombre y el código del trabajador.");
      return;
    }

    setGuardandoTrabajador(true);
    setError("");

    try {
      const respuesta = await fetch(`${API_BASE}/trabajadores`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(construirPayloadTrabajador(nuevoTrabajador)),
      });

      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error creando trabajador");
      }

      setNuevoTrabajador({ ...TRABAJADOR_FORM_VACIO });

      await cargarDatos();

      alert("Trabajador creado correctamente.");
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setGuardandoTrabajador(false);
    }
  };

  const guardarTrabajadorEditado = async (event) => {
    event.preventDefault();

    if (
      !trabajadorEditando?.nombre.trim() ||
      !trabajadorEditando?.codigo.trim()
    ) {
      setError("Escribe el nombre y el código del trabajador.");
      return;
    }

    setGuardandoTrabajador(true);
    setError("");

    try {
      const respuesta = await fetch(
        `${API_BASE}/trabajadores/${trabajadorEditando.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            construirPayloadTrabajador(trabajadorEditando),
          ),
        },
      );

      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error actualizando trabajador");
      }

      setTrabajadorEditando(null);
      await cargarDatos();
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setGuardandoTrabajador(false);
    }
  };

  const cambiarActivoTrabajador = async (trabajador) => {
    try {
      setError("");

      const respuesta = await fetch(
        `${API_BASE}/trabajadores/${trabajador.id}/activo`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            activo: !normalizarActivo(trabajador.activo),
          }),
        },
      );

      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error cambiando trabajador");
      }

      await cargarDatos();
    } catch (error) {
      console.error(error);
      setError(error.message);
    }
  };

  // =========================================
  // CREAR / EDITAR / ELIMINAR CASA
  // =========================================

  const construirPayloadCasa = (formulario, minutos) => ({
    nombre: formulario.nombre.trim(),
    nombre_cliente: formulario.nombre_cliente.trim() || null,
    apellidos_cliente: formulario.apellidos_cliente.trim() || null,
    direccion: formulario.direccion.trim() || null,
    contacto: formulario.contacto.trim() || null,
    codigo_postal: formulario.codigo_postal.trim() || null,
    poblacion: formulario.poblacion.trim() || null,
    tipo: formulario.tipo || null,
    frecuencia_texto: formulario.frecuencia_texto.trim() || null,
    visitas_por_periodo:
      formulario.visitas_por_periodo === ""
        ? null
        : Number(formulario.visitas_por_periodo),
    periodo_dias:
      formulario.periodo_dias === "" ? null : Number(formulario.periodo_dias),
    precio_hora:
      formulario.precio_hora === "" ? null : formulario.precio_hora,
    duracion_minutos: minutos,
    emite_factura: formulario.emite_factura ? 1 : 0,
    observaciones: formulario.observaciones.trim() || null,
  });

  const guardarCasa = async (event) => {
    event.preventDefault();

    const formulario = casaEditando ?? nuevaCasa;

    if (!formulario.nombre.trim()) {
      setError("Escribe el nombre de la casa.");
      return;
    }

    const duracion = parsearHorasAMinutos(formulario.duracion_minutos);

    if (duracion.error) {
      setError("");
      setErrorDuracionCasa(duracion.error);
      return;
    }

    setGuardandoCasa(true);
    setError("");
    setErrorDuracionCasa("");

    try {
      const esEdicion = Boolean(casaEditando);

      const respuesta = await fetch(
        esEdicion ? `${API_BASE}/casas/${casaEditando.id}` : `${API_BASE}/casas`,
        {
          method: esEdicion ? "PUT" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            construirPayloadCasa(formulario, duracion.minutos),
          ),
        },
      );

      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error guardando la casa");
      }

      if (esEdicion) {
        setCasaEditando(null);
      } else {
        setNuevaCasa({ ...CASA_FORM_VACIA });
      }

      await cargarDatos();
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setGuardandoCasa(false);
    }
  };

  const eliminarCasa = async (casa) => {
    const confirmado = window.confirm(
      `¿Eliminar la casa "${casa.nombre}"? Esta acción no se puede deshacer.`,
    );

    if (!confirmado) {
      return;
    }

    try {
      setError("");

      const respuesta = await fetch(`${API_BASE}/casas/${casa.id}`, {
        method: "DELETE",
      });

      const datos = await respuesta.json();

      if (respuesta.status === 409) {
        const detalle = datos.detalle
          ? ` (${datos.detalle.horarios} horarios, ${datos.detalle.facturas} facturas)`
          : "";

        setError(
          `${datos.error}${detalle}. ${
            datos.sugerencia || "Desactívala en su lugar."
          }`,
        );
        return;
      }

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error eliminando la casa");
      }

      if (casaEditando?.id === casa.id) {
        setCasaEditando(null);
      }

      await cargarDatos();
    } catch (error) {
      console.error(error);
      setError(error.message);
    }
  };

  const formularioCasa = casaEditando ?? nuevaCasa;

  const cambiarCampoCasa = (campo, valor) => {
    if (casaEditando) {
      setCasaEditando({ ...casaEditando, [campo]: valor });
    } else {
      setNuevaCasa({ ...nuevaCasa, [campo]: valor });
    }
  };

  const cambiarActivoCasa = async (casa) => {
    try {
      setError("");

      const respuesta = await fetch(`${API_BASE}/casas/${casa.id}/activo`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          activo: !normalizarActivo(casa.activo),
        }),
      });

      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error cambiando casa");
      }

      await cargarDatos();
    } catch (error) {
      console.error(error);
      setError(error.message);
    }
  };

  // =========================================
  // SELECCIONAR IMAGEN
  // =========================================

  const seleccionarImagen = (event) => {
    const archivo = event.target.files[0];

    if (!archivo) {
      return;
    }

    setImagen(archivo);
    setResultado(null);
    setError("");
    setEditandoIndex(null);
    setServicioManual(crearServicioManualVacio());
    setPestanaHorario("analizar");
  };

  // Descarta la revisión actual y vuelve a la pantalla de carga de imagen.
  const volverACargarImagen = () => {
    const confirmado = window.confirm(
      "¿Descartar la revisión actual y cargar otra imagen?",
    );

    if (!confirmado) {
      return;
    }

    setResultado(null);
    setImagen(null);
    setEditandoIndex(null);
    setCasaCreandoIndex(null);
    setCasaManualIndex(null);
    setNombreCasaManual("");
    setErrorCasaManual("");
    setServicioManual(crearServicioManualVacio());
    setError("");
    setPestanaHorario("analizar");

    // Sin esto, elegir el mismo archivo otra vez no dispara el onChange.
    if (inputImagenRef.current) {
      inputImagenRef.current.value = "";
    }
  };

  // =========================================
  // ANALIZAR IMAGEN
  // =========================================

  const analizarImagen = async () => {
    if (!imagen) {
      setError("Selecciona una imagen primero.");
      return;
    }

    setCargando(true);
    setError("");
    setResultado(null);
    setEditandoIndex(null);
    setServicioManual(crearServicioManualVacio());

    try {
      const formData = new FormData();
      formData.append("imagen", imagen);

      const respuesta = await fetch(`${API_BASE}/horarios/analizar`, {
        method: "POST",
        body: formData,
      });

      const datos = await respuesta.json();

      if (!respuesta.ok) {
        throw new Error(datos.error || "Error analizando la imagen");
      }

      setResultado(datos);
      setEditandoIndex(null);
      // El análisis ha terminado: pasamos a la pestaña de revisión.
      setPestanaHorario("revisar");
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setCargando(false);
    }
  };

  // =========================================
  // ACTUALIZAR SERVICIO
  // =========================================

  const actualizarServicio = (index, campo, valor) => {
    setResultado((actual) => {
      const serviciosActualizados = [...actual.servicios];

      const servicio = {
        ...serviciosActualizados[index],
      };

      // ---------------------------------
      // CAMBIAR CASA
      // ---------------------------------

      if (campo === "casa") {
        const casaSeleccionada = casasActivas.find(
          (casa) => casa.id === Number(valor),
        );

        if (casaSeleccionada) {
          servicio.casa = {
            nombre: casaSeleccionada.nombre,
            encontrada: true,
            datos: casaSeleccionada,
          };
        }
      }

      // ---------------------------------
      // OTROS CAMPOS
      // ---------------------------------
      else {
        servicio[campo] = valor;
      }

      serviciosActualizados[index] = servicio;

      return {
        ...actual,
        servicios: serviciosActualizados,
      };
    });
  };

  // =========================================
  // FILA MANUAL DE LA REVISIÓN
  // =========================================

  const actualizarServicioManual = (campo, valor) => {
    setServicioManual((actual) => {
      if (campo === "casa") {
        const casaSeleccionada = casasActivas.find(
          (casa) => casa.id === Number(valor),
        );

        if (!casaSeleccionada) {
          return {
            ...actual,
            casa: { nombre: "", encontrada: false, datos: null },
          };
        }

        return {
          ...actual,
          casa: {
            nombre: casaSeleccionada.nombre,
            encontrada: true,
            datos: casaSeleccionada,
          },
        };
      }

      return {
        ...actual,
        [campo]: valor,
      };
    });
  };

  const actualizarTrabajadorManual = (trabajadorIndex, codigo) => {
    setServicioManual((actual) => {
      const trabajadorEncontrado = trabajadoresActivos.find(
        (item) => item.codigo === codigo,
      );

      if (!trabajadorEncontrado) {
        return actual;
      }

      const trabajadores = [...actual.trabajadores];

      trabajadores[trabajadorIndex] = {
        encontrado: true,
        trabajador: trabajadorEncontrado,
      };

      return { ...actual, trabajadores };
    });
  };

  const añadirTrabajadorManual = () => {
    setServicioManual((actual) => ({
      ...actual,
      trabajadores: [
        ...actual.trabajadores,
        { encontrado: false, codigo: "" },
      ],
    }));
  };

  const eliminarTrabajadorManual = (trabajadorIndex) => {
    setServicioManual((actual) => ({
      ...actual,
      trabajadores: actual.trabajadores.filter(
        (_, index) => index !== trabajadorIndex,
      ),
    }));
  };

  const agregarServicioManual = () => {
    if (!servicioManualTieneDatos(servicioManual)) {
      setError(
        "Selecciona una casa, un horario y al menos un trabajador para añadir el servicio.",
      );
      return;
    }

    if (!servicioManualCompleto(servicioManual)) {
      setError(
        "Completa la casa, las horas y los trabajadores antes de añadir el servicio.",
      );
      return;
    }

    setResultado((actual) => {
      if (!actual) {
        return actual;
      }

      return {
        ...actual,
        servicios: [
          ...actual.servicios,
          {
            ...servicioManual,
            manual: true,
          },
        ],
      };
    });

    setServicioManual(crearServicioManualVacio());
    setError("");
  };

  // =========================================
  // CREAR CASA DESDE LA REVISIÓN
  // =========================================

  // Crea la casa (o recupera la existente si el nombre ya está registrado) y
  // la asigna al servicio indicado. Lanza un Error si algo falla.
  const crearCasaYAsignar = async (servicioIndex, nombre) => {
    const nombreLimpio = String(nombre || "").trim();

    if (!nombreLimpio) {
      throw new Error("Escribe el nombre de la casa.");
    }

    const respuesta = await fetch(`${API_BASE}/casas`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ nombre: nombreLimpio }),
    });

    const datos = await respuesta.json().catch(() => ({}));

    let casa = null;

    if (respuesta.ok && datos.ok) {
      casa = datos.casa;
    } else if (respuesta.status === 409) {
      // La casa ya existe (el nombre es único): la buscamos para asignarla.
      const respuestaCasas = await fetch(`${API_BASE}/casas`);
      const datosCasas = await respuestaCasas.json().catch(() => ({}));

      if (!respuestaCasas.ok || !datosCasas.ok) {
        throw new Error(datos.error || "Esa casa ya existe.");
      }

      const existente = (datosCasas.casas || []).find(
        (item) =>
          String(item.nombre || "")
            .trim()
            .toLowerCase() === nombreLimpio.toLowerCase(),
      );

      if (!existente) {
        throw new Error(datos.error || "Esa casa ya existe.");
      }

      casa = existente;
      setCasas(datosCasas.casas || []);
    } else {
      throw new Error(datos.error || "Error creando la casa");
    }

    if (!casa) {
      throw new Error("No se pudo crear la casa.");
    }

    if (servicioIndex === "manual") {
      setServicioManual((actual) => ({
        ...actual,
        casa: {
          nombre: casa.nombre,
          encontrada: true,
          datos: casa,
        },
      }));
    } else {
      setResultado((actual) => {
        const servicioActual = actual?.servicios[servicioIndex];

        if (!servicioActual) {
          return actual;
        }

        const serviciosActualizados = [...actual.servicios];

        serviciosActualizados[servicioIndex] = {
          ...servicioActual,
          casa: {
            nombre: casa.nombre,
            encontrada: true,
            datos: casa,
          },
        };

        return {
          ...actual,
          servicios: serviciosActualizados,
        };
      });
    }

    // Refrescamos el catálogo para que la casa aparezca en los desplegables.
    setCasas((actual) =>
      actual.some((item) => item.id === casa.id) ? actual : [...actual, casa],
    );

    return casa;
  };

  // Alta manual: el usuario escribe o corrige el nombre de la casa.
  const abrirCasaManual = (servicioIndex) => {
    const servicio =
      servicioIndex === "manual"
        ? servicioManual
        : resultado?.servicios[servicioIndex];

    setCasaManualIndex(servicioIndex);
    setNombreCasaManual(String(servicio?.casa?.nombre || "").trim());
    setErrorCasaManual("");
  };

  const cerrarCasaManual = () => {
    if (creandoCasaManual) {
      return;
    }

    setCasaManualIndex(null);
    setNombreCasaManual("");
    setErrorCasaManual("");
  };

  const confirmarCasaManual = async (event) => {
    event.preventDefault();

    const nombre = nombreCasaManual.trim();

    if (!nombre) {
      setErrorCasaManual("Escribe el nombre de la casa.");
      return;
    }

    setCreandoCasaManual(true);
    setErrorCasaManual("");

    try {
      await crearCasaYAsignar(casaManualIndex, nombre);
      setCasaManualIndex(null);
      setNombreCasaManual("");
    } catch (error) {
      console.error(error);
      setErrorCasaManual(error.message);
    } finally {
      setCreandoCasaManual(false);
    }
  };

  // Alta rápida: usa el nombre detectado por la IA tal cual.
  const crearCasaDesdeRevision = async (servicioIndex) => {
    const servicio = resultado?.servicios[servicioIndex];
    const nombre = String(servicio?.casa?.nombre || "").trim();

    // Sin nombre detectado no hay nada que crear: abrimos el alta manual.
    if (!nombre) {
      abrirCasaManual(servicioIndex);
      return;
    }

    setCasaCreandoIndex(servicioIndex);
    setError("");

    try {
      await crearCasaYAsignar(servicioIndex, nombre);
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setCasaCreandoIndex(null);
    }
  };

  // =========================================
  // ACTUALIZAR TRABAJADOR
  // =========================================

  const actualizarTrabajador = (servicioIndex, trabajadorIndex, codigo) => {
    setResultado((actual) => {
      const serviciosActualizados = [...actual.servicios];

      const servicio = {
        ...serviciosActualizados[servicioIndex],
      };

      const trabajadoresActualizados = [...servicio.trabajadores];

      const trabajadorEncontrado = trabajadoresActivos.find(
        (item) => item.codigo === codigo,
      );

      if (!trabajadorEncontrado) {
        return actual;
      }

      trabajadoresActualizados[trabajadorIndex] = {
        encontrado: true,
        trabajador: trabajadorEncontrado,
      };

      servicio.trabajadores = trabajadoresActualizados;

      serviciosActualizados[servicioIndex] = servicio;

      return {
        ...actual,
        servicios: serviciosActualizados,
      };
    });
  };

  // =========================================
  // AÑADIR TRABAJADOR
  // =========================================

  const añadirTrabajador = (servicioIndex) => {
    setResultado((actual) => {
      const serviciosActualizados = [...actual.servicios];

      const servicio = {
        ...serviciosActualizados[servicioIndex],
      };

      servicio.trabajadores = [
        ...servicio.trabajadores,
        {
          encontrado: false,
          codigo: "",
        },
      ];

      serviciosActualizados[servicioIndex] = servicio;

      return {
        ...actual,
        servicios: serviciosActualizados,
      };
    });
  };

  // =========================================
  // ELIMINAR TRABAJADOR
  // =========================================

  const eliminarTrabajador = (servicioIndex, trabajadorIndex) => {
    setResultado((actual) => {
      const serviciosActualizados = [...actual.servicios];

      const servicio = {
        ...serviciosActualizados[servicioIndex],
      };

      servicio.trabajadores = servicio.trabajadores.filter(
        (_, index) => index !== trabajadorIndex,
      );

      serviciosActualizados[servicioIndex] = servicio;

      return {
        ...actual,
        servicios: serviciosActualizados,
      };
    });
  };

  // =========================================
  // ELIMINAR SERVICIO (CASA) DE LA LISTA
  // =========================================

  const eliminarServicio = (servicioIndex) => {
    setResultado((actual) => {
      if (!actual) {
        return actual;
      }

      return {
        ...actual,
        servicios: actual.servicios.filter(
          (_, index) => index !== servicioIndex,
        ),
      };
    });

    setEditandoIndex((actual) => {
      if (actual === null) {
        return null;
      }

      if (actual === servicioIndex) {
        return null;
      }

      return actual > servicioIndex ? actual - 1 : actual;
    });
  };

  // =========================================
  // COMPROBAR ERRORES
  // =========================================

  const servicioTieneErrores = (servicio) => {
    return (
      !servicio.casa.encontrada ||
      !servicio.hora_inicio ||
      !servicio.hora_fin ||
      servicio.trabajadores.some(
        (trabajador) => !trabajador.encontrado || !trabajador.trabajador,
      )
    );
  };

  // =========================================
  // CONTAR ERRORES
  // =========================================

  const contarErrores = () => {
    if (!resultado) {
      return 0;
    }

    return resultado.servicios.filter(servicioTieneErrores).length;
  };

  // =========================================
  // GUARDAR HORARIO COMPLETO
  // =========================================

  const guardarHorario = async () => {
    const serviciosRevision = [...(resultado?.servicios || [])];

    // Si la fila manual tiene datos, se guarda junto al resto aunque no se
    // haya pulsado "Añadir servicio".
    if (servicioManualTieneDatos(servicioManual)) {
      if (!servicioManualCompleto(servicioManual)) {
        setError(
          "Completa la fila manual (casa, horas y trabajadores) o límpiala antes de guardar.",
        );
        return;
      }

      serviciosRevision.push(servicioManual);
    }

    if (!resultado || serviciosRevision.length === 0) {
      setError("No hay servicios para guardar.");
      return;
    }

    const errores = serviciosRevision.filter(servicioTieneErrores);

    if (errores.length > 0) {
      setError(`Hay ${errores.length} servicios pendientes de revisar.`);
      return;
    }

    if (!fecha) {
      setError("Selecciona una fecha.");
      return;
    }

    setGuardando(true);
    setError("");

    try {
      const serviciosParaGuardar = serviciosRevision.map((servicio) => ({
        casa_id: servicio.casa.datos.id,
        casa: servicio.casa.nombre,
        hora_inicio: servicio.hora_inicio,
        hora_fin: servicio.hora_fin,
        trabajadores: servicio.trabajadores.map(
          (trabajador) => trabajador.trabajador.id,
        ),
      }));

      const respuesta = await fetch(`${API_BASE}/horarios/guardar-completo`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fecha,
          imagen_original: imagen?.name || null,
          servicios: serviciosParaGuardar,
        }),
      });

      const datos = await respuesta.json();

      if (!respuesta.ok || !datos.ok) {
        throw new Error(datos.error || "Error guardando el horario");
      }

      alert(
        `Horario guardado correctamente.\n\n` +
          `Servicios guardados: ${datos.servicios_guardados}`,
      );

      setServicioManual(crearServicioManualVacio());
      setRecargaResumen((valor) => valor + 1);
      await cargarHistorial();
    } catch (error) {
      console.error(error);
      setError(error.message);
    } finally {
      setGuardando(false);
    }
  };

  // =========================================
  // RENDER
  // =========================================

  return (
    <>
      {/* ================================= */}
      {/* DATOS */}
      {/* ================================= */}

        {seccion === "horarios" && !cargandoDatos && (
          <div className="datos-referencia">
            <div className="dato-box">
              <span>Casas activas</span>
              <strong>{casasActivas.length}</strong>
            </div>

            <div className="dato-box">
              <span>Trabajadores activos</span>
              <strong>{trabajadoresActivos.length}</strong>
            </div>

            <div className="dato-box">
              <span>Días guardados</span>
              <strong>{historial.length}</strong>
            </div>
          </div>
        )}

        {/* ================================= */}
        {/* GESTIÓN */}
        {/* ================================= */}

        {seccion === "gestion" && (
          <section className="card">
            <div className="gestion-header">
              <div>
                <h2>Gestión</h2>

                <p>Administra las casas y trabajadores registrados.</p>
              </div>
            </div>

            <div
              className="pestanas pestanas-gestion"
              role="tablist"
              aria-label="Gestión"
            >
              <button
                type="button"
                role="tab"
                id="tab-casas"
                aria-selected={pestanaGestion === "casas"}
                aria-controls="panel-casas"
                className={`pestana ${
                  pestanaGestion === "casas" ? "pestana-activa" : ""
                }`}
                onClick={() => setPestanaGestion("casas")}
              >
                Casas
                <span className="pestana-badge">{casas.length}</span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-trabajadores"
                aria-selected={pestanaGestion === "trabajadores"}
                aria-controls="panel-trabajadores"
                className={`pestana ${
                  pestanaGestion === "trabajadores" ? "pestana-activa" : ""
                }`}
                onClick={() => setPestanaGestion("trabajadores")}
              >
                Trabajadores
                <span className="pestana-badge">{trabajadores.length}</span>
              </button>
            </div>

            {pestanaGestion === "casas" && (
              <div
                className="gestion-panel"
                id="panel-casas"
                role="tabpanel"
                aria-labelledby="tab-casas"
              >
                {/* FORMULARIO DE CASA */}

                <div className="gestion-seccion">
                  <div className="gestion-seccion-cabecera">
                    <h3>{casaEditando ? "Editar casa" : "Añadir casa"}</h3>

                    {casaEditando && (
                      <span className="gestion-contador">
                        Editando: {casaEditando.nombre || "casa"}
                      </span>
                    )}
                  </div>

                  <form onSubmit={guardarCasa} className="form-casa">
                    <div className="form-grid">
                      <label className="campo-form">
                        <span>Nombre de la casa *</span>
                        <input
                          type="text"
                          value={formularioCasa.nombre}
                          onChange={(event) =>
                            cambiarCampoCasa("nombre", event.target.value)
                          }
                          required
                        />
                      </label>

                      <label className="campo-form">
                        <span>Nombre del cliente</span>
                        <input
                          type="text"
                          value={formularioCasa.nombre_cliente}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "nombre_cliente",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Apellidos del cliente</span>
                        <input
                          type="text"
                          value={formularioCasa.apellidos_cliente}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "apellidos_cliente",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Contacto</span>
                        <input
                          type="text"
                          value={formularioCasa.contacto}
                          onChange={(event) =>
                            cambiarCampoCasa("contacto", event.target.value)
                          }
                        />
                      </label>

                      <label className="campo-form campo-ancho">
                        <span>Dirección</span>
                        <input
                          type="text"
                          value={formularioCasa.direccion}
                          onChange={(event) =>
                            cambiarCampoCasa("direccion", event.target.value)
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Código postal</span>
                        <input
                          type="text"
                          value={formularioCasa.codigo_postal}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "codigo_postal",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Población</span>
                        <input
                          type="text"
                          value={formularioCasa.poblacion}
                          onChange={(event) =>
                            cambiarCampoCasa("poblacion", event.target.value)
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Tipo de servicio</span>
                        <select
                          value={formularioCasa.tipo}
                          onChange={(event) =>
                            cambiarCampoCasa("tipo", event.target.value)
                          }
                        >
                          <option value="">Sin clasificar</option>
                          {TIPOS_SERVICIO.map((tipo) => (
                            <option key={tipo.valor} value={tipo.valor}>
                              {tipo.etiqueta}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="campo-form">
                        <span>Frecuencia</span>
                        <input
                          type="text"
                          placeholder="Ej.: SEMANAL, C/15 DÍAS"
                          value={formularioCasa.frecuencia_texto}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "frecuencia_texto",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Visitas por periodo</span>
                        <input
                          type="number"
                          min="0"
                          max="255"
                          value={formularioCasa.visitas_por_periodo}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "visitas_por_periodo",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Días del periodo</span>
                        <input
                          type="number"
                          min="1"
                          max="3650"
                          value={formularioCasa.periodo_dias}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "periodo_dias",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Precio por hora (€)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formularioCasa.precio_hora}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "precio_hora",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-duracion">
                        <span>Horas totales de la casa (h)</span>

                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="Ej.: 4 o 1,5"
                          aria-label="Horas totales de la casa (horas)"
                          aria-invalid={
                            errorDuracionCasa ? "true" : undefined
                          }
                          aria-describedby={
                            errorDuracionCasa
                              ? "error-duracion-casa"
                              : undefined
                          }
                          value={formularioCasa.duracion_minutos}
                          onChange={(event) => {
                            setErrorDuracionCasa("");
                            cambiarCampoCasa(
                              "duracion_minutos",
                              event.target.value,
                            );
                          }}
                        />

                        {errorDuracionCasa ? (
                          <small
                            className="campo-error"
                            id="error-duracion-casa"
                            role="alert"
                          >
                            {errorDuracionCasa}
                          </small>
                        ) : (
                          <small className="campo-ayuda">
                            Trabajo total de la casa. Se reparte entre los
                            trabajadores asignados y no cambia al añadir o
                            quitar trabajadores.
                          </small>
                        )}
                      </label>

                      <label className="campo-form campo-checkbox">
                        <input
                          type="checkbox"
                          checked={formularioCasa.emite_factura}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "emite_factura",
                              event.target.checked,
                            )
                          }
                        />
                        <span>Emite factura</span>
                      </label>

                      <label className="campo-form campo-ancho">
                        <span>Observaciones</span>
                        <textarea
                          rows="3"
                          value={formularioCasa.observaciones}
                          onChange={(event) =>
                            cambiarCampoCasa(
                              "observaciones",
                              event.target.value,
                            )
                          }
                        />
                      </label>
                    </div>

                    <div className="form-actions">
                      <button
                        type="submit"
                        className="btn-primary"
                        disabled={guardandoCasa}
                      >
                        {guardandoCasa
                          ? "Guardando..."
                          : casaEditando
                            ? "Guardar cambios"
                            : "+ Añadir casa"}
                      </button>

                      {casaEditando && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => {
                            setErrorDuracionCasa("");
                            setCasaEditando(null);
                          }}
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                {/* LISTADO DE CASAS */}

                <div className="gestion-seccion">
                  <div className="gestion-seccion-cabecera">
                    <h3>Casas registradas</h3>

                    <span className="gestion-contador">
                      {casas.length} registradas · {casasPendientes} con datos
                      pendientes
                    </span>
                  </div>

                  <div className="barra-busqueda">
                    <input
                      type="search"
                      placeholder="Buscar por nombre, cliente, dirección o población"
                      aria-label="Buscar casa"
                      value={busquedaCasa}
                      onChange={(event) => setBusquedaCasa(event.target.value)}
                    />

                    <label className="filtro-pendientes">
                      <input
                        type="checkbox"
                        checked={soloPendientes}
                        onChange={(event) =>
                          setSoloPendientes(event.target.checked)
                        }
                      />
                      Solo con datos pendientes
                    </label>
                  </div>

                  <div className="lista-gestion lista-casas">
                    {casas.length === 0 ? (
                      <p className="gestion-vacio">
                        No hay casas registradas.
                      </p>
                    ) : casasFiltradas.length === 0 ? (
                      <p className="gestion-vacio">
                        Ninguna casa coincide con la búsqueda.
                      </p>
                    ) : (
                      casasFiltradas.map((casa) => {
                        const activa = normalizarActivo(casa.activo);
                        const pendiente = normalizarActivo(
                          casa.datos_pendientes,
                        );
                        const faltantes = casa.campos_faltantes || [];

                        return (
                          <div
                            className={`item-gestion item-casa ${
                              activa ? "" : "item-inactivo"
                            }`}
                            key={casa.id}
                          >
                            <div className="item-casa-datos">
                              <div className="item-casa-titulo">
                                <button
                                  type="button"
                                  className="btn-link btn-nombre-casa"
                                  onClick={() => abrirPerfilCasa(casa)}
                                  title="Ver horas trabajadas en esta casa"
                                >
                                  {casa.nombre}
                                </button>

                                {!activa && (
                                  <span className="badge badge-inactiva">
                                    Inactiva
                                  </span>
                                )}

                                {pendiente && (
                                  <span
                                    className="badge badge-pendiente"
                                    title={
                                      faltantes.length > 0
                                        ? `Falta: ${faltantes.join(", ")}`
                                        : "Faltan datos"
                                    }
                                  >
                                    Datos pendientes
                                  </span>
                                )}
                              </div>

                              <div className="item-casa-detalle">
                                <span>
                                  {[casa.nombre_cliente, casa.apellidos_cliente]
                                    .filter(Boolean)
                                    .join(" ") || "Sin cliente"}
                                </span>
                                <span>
                                  {casa.direccion || "Sin dirección"}
                                </span>
                                <span>
                                  {[casa.codigo_postal, casa.poblacion]
                                    .filter(Boolean)
                                    .join(" ") || "Sin población"}
                                </span>
                                <span>{casa.contacto || "Sin contacto"}</span>
                                <span>
                                  {formatearDuracionHoras(
                                    casa.duracion_minutos,
                                  )}
                                </span>
                                <span>
                                  {casa.frecuencia_texto || "Sin frecuencia"}
                                </span>
                                <span>
                                  {casa.precio_hora === null ||
                                  casa.precio_hora === undefined
                                    ? "Sin precio"
                                    : `${Number(casa.precio_hora).toFixed(2)} €/h`}
                                </span>
                              </div>

                              {pendiente && faltantes.length > 0 && (
                                <p className="item-casa-faltantes">
                                  Falta: {faltantes.join(", ")}
                                </p>
                              )}
                            </div>

                            <div className="item-acciones">
                              <button
                                type="button"
                                className="btn-mini"
                                onClick={() => abrirPerfilCasa(casa)}
                              >
                                Perfil
                              </button>

                              <button
                                type="button"
                                className="btn-mini"
                                onClick={() => {
                                  setErrorDuracionCasa("");
                                  setCasaEditando({
                                    ...casaAFormulario(casa),
                                    id: casa.id,
                                  });
                                }}
                              >
                                Editar
                              </button>

                              <button
                                type="button"
                                className="btn-mini"
                                onClick={() => cambiarActivoCasa(casa)}
                              >
                                {activa ? "Desactivar" : "Activar"}
                              </button>

                              <button
                                type="button"
                                className="btn-mini btn-peligro"
                                onClick={() => eliminarCasa(casa)}
                              >
                                Eliminar
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {pestanaGestion === "trabajadores" && (
              <div
                className="gestion-panel"
                id="panel-trabajadores"
                role="tabpanel"
                aria-labelledby="tab-trabajadores"
              >
                {/* FORMULARIO DE TRABAJADOR */}

                <div className="gestion-seccion">
                  <div className="gestion-seccion-cabecera">
                    <h3>
                      {trabajadorEditando
                        ? "Editar trabajador"
                        : "Añadir trabajador"}
                    </h3>

                    {trabajadorEditando && (
                      <span className="gestion-contador">
                        Editando:{" "}
                        {nombreCompletoTrabajador(trabajadorEditando)}
                      </span>
                    )}
                  </div>

                  <form
                    onSubmit={
                      trabajadorEditando
                        ? guardarTrabajadorEditado
                        : crearTrabajador
                    }
                    className="form-trabajador"
                  >
                    <div className="form-grid">
                      <label className="campo-form">
                        <span>Nombre *</span>
                        <input
                          type="text"
                          value={
                            trabajadorEditando
                              ? trabajadorEditando.nombre
                              : nuevoTrabajador.nombre
                          }
                          onChange={(event) =>
                            cambiarCampoTrabajador(
                              "nombre",
                              event.target.value,
                            )
                          }
                          required
                        />
                      </label>

                      <label className="campo-form">
                        <span>Apellidos</span>
                        <input
                          type="text"
                          value={
                            trabajadorEditando
                              ? trabajadorEditando.apellidos || ""
                              : nuevoTrabajador.apellidos
                          }
                          onChange={(event) =>
                            cambiarCampoTrabajador(
                              "apellidos",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Código o clave *</span>
                        <input
                          type="text"
                          maxLength="10"
                          value={
                            trabajadorEditando
                              ? trabajadorEditando.codigo
                              : nuevoTrabajador.codigo
                          }
                          onChange={(event) =>
                            cambiarCampoTrabajador(
                              "codigo",
                              event.target.value.toUpperCase(),
                            )
                          }
                          required
                        />
                      </label>

                      <label className="campo-form">
                        <span>Contacto</span>
                        <input
                          type="text"
                          value={
                            trabajadorEditando
                              ? trabajadorEditando.contacto || ""
                              : nuevoTrabajador.contacto
                          }
                          onChange={(event) =>
                            cambiarCampoTrabajador(
                              "contacto",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form">
                        <span>Población</span>
                        <input
                          type="text"
                          value={
                            trabajadorEditando
                              ? trabajadorEditando.poblacion || ""
                              : nuevoTrabajador.poblacion
                          }
                          onChange={(event) =>
                            cambiarCampoTrabajador(
                              "poblacion",
                              event.target.value,
                            )
                          }
                        />
                      </label>

                      <label className="campo-form campo-ancho">
                        <span>Dirección</span>
                        <input
                          type="text"
                          value={
                            trabajadorEditando
                              ? trabajadorEditando.direccion || ""
                              : nuevoTrabajador.direccion
                          }
                          onChange={(event) =>
                            cambiarCampoTrabajador(
                              "direccion",
                              event.target.value,
                            )
                          }
                        />
                      </label>
                    </div>

                    <div className="form-actions">
                      <button
                        type="submit"
                        className="btn-primary"
                        disabled={guardandoTrabajador}
                      >
                        {guardandoTrabajador
                          ? "Guardando..."
                          : trabajadorEditando
                            ? "Guardar cambios"
                            : "+ Añadir trabajador"}
                      </button>

                      {trabajadorEditando && (
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setTrabajadorEditando(null)}
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                {/* RESUMEN DE HORAS TRABAJADAS */}

                <div className="gestion-seccion">
                  <div className="gestion-seccion-cabecera">
                    <h3>Horas trabajadas</h3>

                    <span className="gestion-contador">
                      Total del día:{" "}
                      <strong>
                        {formatearMinutosTrabajados(totalMinutosResumen)}
                      </strong>
                    </span>
                  </div>

                  <div className="resumen-fecha">
                    <label htmlFor="fecha-resumen">Fecha</label>

                    <button
                      type="button"
                      className="btn-secondary btn-fecha"
                      aria-label="Día anterior"
                      onClick={() => cambiarFechaResumen(-1)}
                    >
                      ◀
                    </button>

                    <input
                      id="fecha-resumen"
                      type="date"
                      value={fechaResumen}
                      onChange={(event) => setFechaResumen(event.target.value)}
                    />

                    <button
                      type="button"
                      className="btn-secondary btn-fecha"
                      aria-label="Día siguiente"
                      onClick={() => cambiarFechaResumen(1)}
                    >
                      ▶
                    </button>

                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setFechaResumen(aISOlocal(new Date()))}
                    >
                      Hoy
                    </button>
                  </div>

                  {errorResumen && <div className="error">{errorResumen}</div>}

                  {cargandoResumen ? (
                    <p className="gestion-vacio">Cargando resumen...</p>
                  ) : resumenTrabajadores.length === 0 ? (
                    <p className="gestion-vacio">
                      No hay trabajadores activos o no tienen horas registradas
                      en esta fecha.
                    </p>
                  ) : (
                    <div className="tabla-responsive">
                      <table className="tabla-datos tabla-resumen">
                        <thead>
                          <tr>
                            <th>Trabajador</th>
                            <th>Código</th>
                            <th>Horas del día</th>
                          </tr>
                        </thead>

                        <tbody>
                          {resumenTrabajadores.map((trabajador) => (
                            <tr key={trabajador.id}>
                              <td>
                                {trabajador.nombre}
                              </td>
                              <td>{trabajador.codigo}</td>
                              <td>
                                {formatearMinutosTrabajados(
                                  trabajador.minutos_trabajados,
                                )}
                              </td>
                            </tr>
                          ))}

                          <tr className="fila-total">
                            <td>
                              <strong>Total</strong>
                            </td>
                            <td />
                            <td>
                              <strong>
                                {formatearMinutosTrabajados(
                                  totalMinutosResumen,
                                )}
                              </strong>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* LISTADO DE TRABAJADORES */}

                <div className="gestion-seccion">
                  <div className="gestion-seccion-cabecera">
                    <h3>Trabajadores registrados</h3>

                    <span className="gestion-contador">
                      {trabajadores.length} registrados ·{" "}
                      {trabajadoresPendientes} con datos pendientes
                    </span>
                  </div>

                  <div className="barra-busqueda">
                    <input
                      type="search"
                      placeholder="Buscar por nombre, apellidos o código"
                      aria-label="Buscar trabajador"
                      value={busquedaTrabajador}
                      onChange={(event) =>
                        setBusquedaTrabajador(event.target.value)
                      }
                    />
                  </div>

                  <div className="lista-gestion lista-trabajadores">
                    {trabajadores.length === 0 ? (
                      <p className="gestion-vacio">
                        No hay trabajadores registrados.
                      </p>
                    ) : trabajadoresFiltrados.length === 0 ? (
                      <p className="gestion-vacio">
                        Ningún trabajador coincide con la búsqueda.
                      </p>
                    ) : (
                      trabajadoresFiltrados.map((trabajador) => {
                        const activo = normalizarActivo(trabajador.activo);
                        const pendiente = normalizarActivo(
                          trabajador.datos_pendientes,
                        );

                        return (
                          <div
                            className={`item-gestion item-trabajador ${
                              activo ? "" : "item-inactivo"
                            }`}
                            key={trabajador.id}
                          >
                            <div className="item-trabajador-datos">
                              <div className="item-casa-titulo">
                                <button
                                  type="button"
                                  className="btn-link btn-nombre-trabajador"
                                  onClick={() =>
                                    abrirPerfilTrabajador(trabajador)
                                  }
                                  title="Ver perfil y horas del trabajador"
                                >
                                  {nombreCompletoTrabajador(trabajador)}
                                </button>

                                <span className="codigo-trabajador">
                                  {trabajador.codigo}
                                </span>

                                {!activo && (
                                  <span className="badge badge-inactiva">
                                    Inactivo
                                  </span>
                                )}

                                {pendiente && (
                                  <span
                                    className="badge badge-pendiente"
                                    title="Faltan datos de contacto, dirección o población"
                                  >
                                    Datos pendientes
                                  </span>
                                )}
                              </div>

                              <div className="item-casa-detalle">
                                <span>
                                  {trabajador.contacto || "Sin contacto"}
                                </span>
                                <span>
                                  {trabajador.poblacion || "Sin población"}
                                </span>
                                {trabajador.direccion && (
                                  <span>{trabajador.direccion}</span>
                                )}
                              </div>
                            </div>

                            <div className="item-acciones">
                              <button
                                type="button"
                                className="btn-mini"
                                onClick={() =>
                                  abrirPerfilTrabajador(trabajador)
                                }
                              >
                                Perfil
                              </button>

                              <button
                                type="button"
                                className="btn-mini"
                                onClick={() =>
                                  setTrabajadorEditando({ ...trabajador })
                                }
                              >
                                Editar
                              </button>

                              <button
                                type="button"
                                className="btn-mini"
                                onClick={() =>
                                  cambiarActivoTrabajador(trabajador)
                                }
                              >
                                {activo ? "Desactivar" : "Activar"}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ================================= */}
        {/* HISTORIAL */}
        {/* ================================= */}

        {seccion === "historial" && (
          <section className="card">
            <div className="gestion-header">
              <div>
                <h2>Historial</h2>

                <p>Consulta y corrige los horarios guardados.</p>
              </div>
            </div>

            {mensajeEdicionHistorial && (
              <div className="mensaje-exito" role="status">
                {mensajeEdicionHistorial}
              </div>
            )}

            {errorEdicionHistorial && (
              <div className="error" role="alert">
                {errorEdicionHistorial}
              </div>
            )}

            {cargandoHistorial && historial.length === 0 ? (
              <p className="gestion-vacio">Cargando historial...</p>
            ) : historial.length === 0 ? (
              <div className="estado-vacio">
                <h3>Todavía no hay horarios guardados</h3>

                <p>
                  Cuando analices y guardes un horario desde la pestaña
                  Horarios, aparecerá aquí para consultarlo cuando quieras.
                </p>

                <Link className="btn-primary estado-vacio-accion" to="/horarios">
                  Ir a Horarios
                </Link>
              </div>
            ) : (
              <div className="historial-layout">
                <div className="historial-lista">
                  {historial.map((dia) => (
                    <div
                      className={`historial-dia ${
                        diaHistorial?.id === dia.id ? "seleccionado" : ""
                      }`}
                      key={dia.id}
                    >
                      <button
                        type="button"
                        className="historial-dia-seleccion"
                        onClick={() => abrirDiaHistorial(dia.id)}
                      >
                        <strong>{formatearFecha(dia.fecha)}</strong>
                        <span>{dia.total_servicios} servicios</span>
                        <span>{dia.estado}</span>
                      </button>

                      <button
                        type="button"
                        className="btn-editar-dia"
                        onClick={() => abrirEditorDiaHistorial(dia)}
                        disabled={
                          eliminandoDiaId === dia.id ||
                          Boolean(editandoDiaHistorial)
                        }
                        title={`Editar el día ${formatearFecha(dia.fecha)}`}
                      >
                        Editar
                      </button>

                      <button
                        type="button"
                        className="btn-eliminar-dia"
                        onClick={() => eliminarDiaHistorial(dia)}
                        disabled={eliminandoDiaId === dia.id}
                        title={`Eliminar el día ${formatearFecha(dia.fecha)}`}
                      >
                        {eliminandoDiaId === dia.id
                          ? "Eliminando..."
                          : "Eliminar"}
                      </button>
                    </div>
                  ))}
                </div>

              <div className="historial-detalle">
                {editandoDiaHistorial ? (
                  <div className="editor-dia">
                    <div className="editor-dia-cabecera">
                      <div>
                        <h3>Editar día</h3>

                        <label
                          className="editor-dia-fecha"
                          htmlFor="fecha-dia-editor"
                        >
                          Fecha del día
                          <input
                            id="fecha-dia-editor"
                            type="date"
                            value={fechaEdicionHistorial}
                            onChange={(event) =>
                              cambiarFechaEdicionHistorial(
                                null,
                                event.target.value,
                              )
                            }
                          />
                        </label>
                      </div>

                      <span>{serviciosEdicionHistorial.length} servicios</span>
                    </div>

                    <div className="tabla-scroll">
                      <table className="tabla-servicios tabla-editor-dia">
                        <thead>
                          <tr>
                            <th scope="col">Fecha</th>
                            <th scope="col">Casa / Cliente</th>
                            <th scope="col">Inicio</th>
                            <th scope="col">Fin</th>
                            <th scope="col">Duración (h)</th>
                            <th
                              scope="col"
                              title="Horas de cada trabajador: la duración de la casa repartida entre los asignados"
                            >
                              Por trabajador
                            </th>
                            <th scope="col">Trabajadores</th>
                            <th scope="col">Observaciones</th>
                            <th scope="col" className="col-acciones">
                              Acciones
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {serviciosEdicionHistorial.map(
                            (servicio, index) => {
                              const minutosHorario = minutosEntreHoras(
                                servicio.hora_inicio,
                                servicio.hora_fin,
                              );
                              const minutosBase = minutosBaseEdicion(servicio);

                              return (
                                <tr
                                  className="fila-edicion"
                                  key={servicio.id || `nuevo-${index}`}
                                >
                                  <td>
                                    <label
                                      htmlFor={`fecha-servicio-${index}`}
                                    >
                                      Fecha
                                    </label>

                                    <input
                                      id={`fecha-servicio-${index}`}
                                      type="date"
                                      value={servicio.fecha}
                                      onChange={(event) =>
                                        cambiarFechaEdicionHistorial(
                                          index,
                                          event.target.value,
                                        )
                                      }
                                    />
                                  </td>

                                  <td>
                                    <label htmlFor={`casa-editor-${index}`}>
                                      Casa
                                    </label>

                                    <select
                                      id={`casa-editor-${index}`}
                                      value={servicio.casa_id}
                                      onChange={(event) => {
                                        const casaSeleccionada = casas.find(
                                          (casa) =>
                                            String(casa.id) ===
                                            event.target.value,
                                        );

                                        actualizarServicioEdicionHistorial(
                                          index,
                                          {
                                            casa_id: event.target.value,
                                            duracion_casa_minutos:
                                              Number(
                                                casaSeleccionada?.duracion_minutos,
                                              ) || 0,
                                          },
                                        );
                                      }}
                                    >
                                      <option value="">
                                        Selecciona una casa
                                      </option>

                                      {casasActivas.map((casa) => (
                                        <option key={casa.id} value={casa.id}>
                                          {casa.nombre}
                                        </option>
                                      ))}
                                    </select>
                                  </td>

                                  <td>
                                    <label
                                      htmlFor={`inicio-editor-${index}`}
                                    >
                                      Inicio
                                    </label>

                                    <input
                                      id={`inicio-editor-${index}`}
                                      type="time"
                                      value={servicio.hora_inicio}
                                      onChange={(event) =>
                                        cambiarHoraInicioEdicionHistorial(
                                          index,
                                          event.target.value,
                                        )
                                      }
                                    />
                                  </td>

                                  <td>
                                    <label htmlFor={`fin-editor-${index}`}>
                                      Fin
                                    </label>

                                    <input
                                      id={`fin-editor-${index}`}
                                      type="time"
                                      value={servicio.hora_fin}
                                      onChange={(event) =>
                                        cambiarHoraFinEdicionHistorial(
                                          index,
                                          event.target.value,
                                        )
                                      }
                                    />
                                  </td>

                                  <td>
                                    <label
                                      htmlFor={`duracion-editor-${index}`}
                                    >
                                      Duración
                                    </label>

                                    <input
                                      id={`duracion-editor-${index}`}
                                      type="number"
                                      min="0.25"
                                      step="0.25"
                                      value={minutosAHorasDecimal(minutosHorario)}
                                      onChange={(event) =>
                                        cambiarDuracionEdicionHistorial(
                                          index,
                                          event.target.value,
                                        )
                                      }
                                    />

                                    <span className="editor-ayuda">
                                      {minutosHorario} min
                                    </span>
                                  </td>

                                  <td>
                                    <span className="editor-ayuda">
                                      {formatearHorasPorTrabajador(
                                        minutosBase,
                                        servicio.trabajadores.filter(
                                          Boolean,
                                        ).length,
                                      )}
                                    </span>
                                  </td>

                                  <td>
                                    <label>Trabajadores</label>

                                    <div className="trabajadores-edicion">
                                      {servicio.trabajadores.map(
                                        (trabajadorId, trabajadorIndex) => (
                                          <div
                                            className="trabajador-edicion"
                                            key={trabajadorIndex}
                                          >
                                            <select
                                              aria-label={`Trabajador ${
                                                trabajadorIndex + 1
                                              } del servicio ${index + 1}`}
                                              value={trabajadorId}
                                              onChange={(event) =>
                                                cambiarTrabajadorEdicionHistorial(
                                                  index,
                                                  trabajadorIndex,
                                                  event.target.value,
                                                )
                                              }
                                            >
                                              <option value="">
                                                Selecciona trabajador
                                              </option>

                                              {trabajadoresActivos.map(
                                                (trabajador) => (
                                                  <option
                                                    key={trabajador.id}
                                                    value={trabajador.id}
                                                  >
                                                    {trabajador.codigo} -{" "}
                                                    {trabajador.nombre}
                                                  </option>
                                                ),
                                              )}
                                            </select>

                                            <button
                                              type="button"
                                              className="btn-x"
                                              aria-label={`Quitar trabajador ${
                                                trabajadorIndex + 1
                                              } del servicio ${index + 1}`}
                                              onClick={() =>
                                                eliminarTrabajadorEdicionHistorial(
                                                  index,
                                                  trabajadorIndex,
                                                )
                                              }
                                            >
                                              ×
                                            </button>
                                          </div>
                                        ),
                                      )}
                                    </div>

                                    <button
                                      type="button"
                                      className="btn-anadir"
                                      onClick={() =>
                                        añadirTrabajadorEdicionHistorial(index)
                                      }
                                    >
                                      + Trabajador
                                    </button>
                                  </td>

                                  <td>
                                    <label
                                      htmlFor={`observaciones-editor-${index}`}
                                    >
                                      Observaciones
                                    </label>

                                    <input
                                      id={`observaciones-editor-${index}`}
                                      type="text"
                                      maxLength={1000}
                                      value={servicio.observaciones}
                                      onChange={(event) =>
                                        actualizarServicioEdicionHistorial(
                                          index,
                                          {
                                            observaciones: event.target.value,
                                          },
                                        )
                                      }
                                      placeholder="Opcional"
                                    />
                                  </td>

                                  <td className="col-acciones">
                                    <button
                                      type="button"
                                      className="btn-eliminar-servicio"
                                      onClick={() =>
                                        eliminarServicioEdicionHistorial(index)
                                      }
                                      disabled={
                                        serviciosEdicionHistorial.length === 1
                                      }
                                      title={
                                        serviciosEdicionHistorial.length === 1
                                          ? "Un día debe tener al menos un servicio"
                                          : "Eliminar este servicio"
                                      }
                                    >
                                      Eliminar
                                    </button>
                                  </td>
                                </tr>
                              );
                            },
                          )}

                          {serviciosEdicionHistorial.length === 0 && (
                            <tr>
                              <td
                                colSpan={9}
                                className="tabla-servicios-vacia"
                              >
                                No hay servicios. Añade uno para guardar el
                                día.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="editor-dia-totales">
                      <span>
                        Horas totales de las casas:{" "}
                        <strong>
                          {formatearMinutosTrabajados(
                            totalesEdicionHistorial.minutosServicio,
                          )}
                        </strong>
                      </span>

                      <span
                        title="Suma de las horas de todos los trabajadores. Coincide con las horas totales de las casas."
                      >
                        Horas individuales:{" "}
                        <strong>
                          {formatearMinutosTrabajados(
                            totalesEdicionHistorial.minutosIndividuales,
                          )}
                        </strong>
                      </span>

                      <span>
                        Trabajadores asignados:{" "}
                        <strong>
                          {totalesEdicionHistorial.trabajadoresAsignados}
                        </strong>
                      </span>
                    </div>

                    <div className="editor-dia-acciones">
                      <button
                        type="button"
                        className="btn-anadir"
                        onClick={añadirServicioEdicionHistorial}
                        disabled={guardandoDiaHistorial}
                      >
                        + Añadir servicio
                      </button>

                      <div className="editor-dia-botones">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={cerrarEditorDiaHistorial}
                          disabled={guardandoDiaHistorial}
                        >
                          Cancelar
                        </button>

                        <button
                          type="button"
                          className="btn-primary"
                          onClick={guardarDiaEditado}
                          disabled={guardandoDiaHistorial}
                        >
                          {guardandoDiaHistorial
                            ? "Guardando..."
                            : "Guardar cambios"}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : !diaHistorial ? (
                  <p className="gestion-vacio">Selecciona un día.</p>
                ) : (
                  <>
                    <div className="historial-detalle-header">
                      <h3>{formatearFecha(diaHistorial.fecha)}</h3>

                      <div className="historial-detalle-acciones">
                        <span>{serviciosHistorial.length} servicios</span>

                        <button
                          type="button"
                          className="btn-editar-dia"
                          onClick={() => abrirEditorDiaHistorial(diaHistorial)}
                        >
                          Editar día
                        </button>
                      </div>
                    </div>

                    <div className="historial-servicios">
                      {serviciosHistorial.map((servicio) => (
                        <div className="historial-servicio" key={servicio.id}>
                          <div>
                            <strong>{servicio.casa}</strong>

                            <span>
                              {formatearHora(servicio.hora_inicio)} →{" "}
                              {formatearHora(servicio.hora_fin)}
                            </span>

                            <span className="editor-ayuda">
                              {formatearMinutosTrabajados(
                                servicio.duracion_minutos,
                              )}
                              {servicio.trabajadores.length > 0
                                ? ` · ${formatearHorasPorTrabajador(
                                    servicio.duracion_minutos,
                                    servicio.trabajadores.length,
                                  )} por trabajador`
                                : ""}
                            </span>

                            {servicio.observaciones && (
                              <span className="historial-observaciones">
                                {servicio.observaciones}
                              </span>
                            )}
                          </div>

                          <div className="trabajadores-celda">
                            {servicio.trabajadores.map((trabajador) => (
                              <span
                                className="trabajador-tag"
                                key={trabajador.id}
                                title={`Horas de este trabajador: ${formatearMinutosTrabajados(
                                  trabajador.minutos_individuales,
                                )}`}
                              >
                                {trabajador.codigo}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
            )}
          </section>
        )}

        {/* ================================= */}
        {/* ANALIZAR / REVISAR (PESTAÑAS) */}
        {/* ================================= */}

        {seccion === "horarios" && (
        <div className="seccion-horarios">
          <div className="pestanas" role="tablist" aria-label="Horarios">
            <button
              type="button"
              role="tab"
              id="tab-analizar"
              aria-selected={pestanaHorario === "analizar"}
              aria-controls="panel-analizar"
              className={`pestana ${
                pestanaHorario === "analizar" ? "pestana-activa" : ""
              }`}
              onClick={() => setPestanaHorario("analizar")}
            >
              1. Analizar horario
            </button>

            <button
              type="button"
              role="tab"
              id="tab-revisar"
              aria-selected={pestanaHorario === "revisar"}
              aria-controls="panel-revisar"
              className={`pestana ${
                pestanaHorario === "revisar" ? "pestana-activa" : ""
              }`}
              onClick={() => setPestanaHorario("revisar")}
              disabled={!resultado}
              title={
                resultado
                  ? "Revisar los servicios detectados"
                  : "Analiza una imagen para revisar los servicios"
              }
            >
              2. Revisar horario

              {resultado && (
                <span className="pestana-badge">
                  {resultado.servicios.length}
                </span>
              )}

              {resultado && contarErrores() > 0 && (
                <span className="pestana-badge pestana-badge-aviso">
                  {contarErrores()}
                </span>
              )}
            </button>
          </div>

          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}

          {pestanaHorario === "analizar" && (
            <section
              className="card"
              id="panel-analizar"
              role="tabpanel"
              aria-labelledby="tab-analizar"
            >
              <div className="panel-analizar">
                <div className="panel-upload">
                  <h2>Analizar horario</h2>

                  <p className="panel-upload-ayuda">
                    Selecciona una fotografía del horario y revísala antes de
                    analizarla.
                  </p>

                  <div className="upload-area">
                    <input
                      id="imagen"
                      ref={inputImagenRef}
                      type="file"
                      accept="image/*"
                      onChange={seleccionarImagen}
                    />

                    <label htmlFor="imagen" className="file-button">
                      Seleccionar archivo
                    </label>

                    {imagen && (
                      <span className="file-name">{imagen.name}</span>
                    )}
                  </div>

                  {imagen ? (
                    <figure className="vista-previa">
                      <img
                        src={vistaPrevia}
                        alt={`Vista previa de ${imagen.name}`}
                      />
                      <figcaption>{imagen.name}</figcaption>
                    </figure>
                  ) : (
                    <div className="vista-previa vista-previa-vacia">
                      <span>No hay ninguna imagen seleccionada</span>
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn-primary btn-analizar"
                    onClick={analizarImagen}
                    disabled={!imagen || cargando}
                  >
                    {cargando ? "Analizando..." : "Analizar horario"}
                  </button>

                  {cargando && (
                    <div className="cargando-panel" role="status">
                      <span className="spinner" aria-hidden="true" />
                      Analizando la imagen con IA. Esto puede tardar unos
                      segundos.
                    </div>
                  )}

                  {resultado && !cargando && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setPestanaHorario("revisar")}
                    >
                      Ver {resultado.servicios.length} servicios detectados →
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

        {/* ================================= */}
        {/* RESULTADO */}
        {/* ================================= */}

        {pestanaHorario === "revisar" && resultado && (
          <section
            className="card"
            id="panel-revisar"
            role="tabpanel"
            aria-labelledby="tab-revisar"
          >
            <div className="resultado-header">
              <div>
                <h2>Revisar horario</h2>

                <div className="resumen-servicios">
                  <span className="dato-chip">
                    {resultado.servicios.length} servicios en la revisión
                  </span>

                  <span
                    className={
                      contarErrores() > 0
                        ? "dato-chip dato-chip-aviso"
                        : "dato-chip dato-chip-ok"
                    }
                  >
                    {contarErrores() > 0
                      ? `${contarErrores()} pendientes de revisión`
                      : "Sin pendientes"}
                  </span>
                </div>
              </div>

              <div className="guardar-panel">
                <label htmlFor="fecha-horario">Fecha</label>

                <input
                  id="fecha-horario"
                  type="date"
                  value={fecha}
                  onChange={(event) => setFecha(event.target.value)}
                />

                <div
                  className={
                    contarErrores() > 0
                      ? "resumen-estado pendiente"
                      : "resumen-estado correcto"
                  }
                >
                  {contarErrores() > 0
                    ? `${contarErrores()} pendientes`
                    : "Todo correcto"}
                </div>

                <button
                  type="button"
                  className="btn-guardar-horario"
                  onClick={guardarHorario}
                  disabled={
                    guardando ||
                    (resultado.servicios.length === 0 &&
                      !servicioManualTieneDatos(servicioManual)) ||
                    contarErrores() > 0
                  }
                >
                  {guardando ? "Guardando..." : "Guardar horario"}
                </button>

                <button
                  type="button"
                  className="btn-volver-imagen"
                  onClick={volverACargarImagen}
                  disabled={guardando}
                  title="Descartar esta revisión y cargar otra foto"
                >
                  ← Cargar otra imagen
                </button>
              </div>
            </div>

            <div className="tabla-scroll">
              <table className="tabla-servicios">
                <thead>
                  <tr>
                    <th scope="col">Casa / Cliente</th>
                    <th scope="col">Hora de inicio</th>
                    <th scope="col">Hora de fin</th>
                    <th scope="col">Trabajadores</th>
                    <th scope="col" className="col-acciones">
                      Acciones
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {resultado.servicios.map((servicio, index) => {
                    const estaEditando = editandoIndex === index;

                    const tieneErrores = servicioTieneErrores(servicio);

                    // =================================
                    // EDICIÓN
                    // =================================

                    if (estaEditando) {
                      return (
                        <tr className="fila-edicion" key={index}>
                          <td>
                            <label htmlFor={`casa-${index}`}>Casa</label>

                            <select
                              id={`casa-${index}`}
                              value={
                                servicio.casa.encontrada &&
                                servicio.casa.datos
                                  ? servicio.casa.datos.id
                                  : ""
                              }
                              className={
                                !servicio.casa.encontrada
                                  ? "select-warning"
                                  : ""
                              }
                              onChange={(event) =>
                                actualizarServicio(
                                  index,
                                  "casa",
                                  event.target.value,
                                )
                              }
                            >
                              {!servicio.casa.encontrada && (
                                <option value="">
                                  {servicio.casa.nombre ||
                                    "Casa sin identificar"}
                                  {" — no registrada"}
                                </option>
                              )}

                              {casasActivas.map((casa) => (
                                <option key={casa.id} value={casa.id}>
                                  {casa.nombre}
                                </option>
                              ))}
                            </select>

                            <div className="acciones-casa">
                              {!servicio.casa.encontrada &&
                                Boolean(servicio.casa.nombre) && (
                                  <button
                                    type="button"
                                    className="btn-anadir-casa"
                                    onClick={() =>
                                      crearCasaDesdeRevision(index)
                                    }
                                    disabled={casaCreandoIndex === index}
                                  >
                                    {casaCreandoIndex === index
                                      ? "Añadiendo..."
                                      : `Añadir «${servicio.casa.nombre}»`}
                                  </button>
                                )}

                              <button
                                type="button"
                                className="btn-anadir-casa btn-casa-manual"
                                onClick={() => abrirCasaManual(index)}
                              >
                                Escribir nombre
                              </button>
                            </div>
                          </td>

                          <td>
                            <label htmlFor={`inicio-${index}`}>Inicio</label>

                            <input
                              id={`inicio-${index}`}
                              type="time"
                              value={servicio.hora_inicio || ""}
                              onChange={(event) =>
                                actualizarServicio(
                                  index,
                                  "hora_inicio",
                                  event.target.value,
                                )
                              }
                            />
                          </td>

                          <td>
                            <label htmlFor={`fin-${index}`}>Fin</label>

                            <input
                              id={`fin-${index}`}
                              type="time"
                              value={servicio.hora_fin || ""}
                              onChange={(event) =>
                                actualizarServicio(
                                  index,
                                  "hora_fin",
                                  event.target.value,
                                )
                              }
                            />
                          </td>

                          <td>
                            <label>Trabajadores</label>

                            <div className="trabajadores-edicion">
                              {servicio.trabajadores.map(
                                (trabajador, trabajadorIndex) => (
                                  <div
                                    className="trabajador-edicion"
                                    key={trabajadorIndex}
                                  >
                                    <select
                                      aria-label={`Trabajador ${
                                        trabajadorIndex + 1
                                      } del servicio ${index + 1}`}
                                      value={
                                        trabajador.encontrado &&
                                        trabajador.trabajador
                                          ? trabajador.trabajador.codigo
                                          : ""
                                      }
                                      className={
                                        !trabajador.encontrado
                                          ? "select-warning"
                                          : ""
                                      }
                                      onChange={(event) =>
                                        actualizarTrabajador(
                                          index,
                                          trabajadorIndex,
                                          event.target.value,
                                        )
                                      }
                                    >
                                      {!trabajador.encontrado && (
                                        <option value="">
                                          {trabajador.codigo ||
                                            "Sin seleccionar"}
                                          {" — no registrado"}
                                        </option>
                                      )}

                                      {trabajadoresActivos.map((item) => (
                                        <option
                                          key={item.id}
                                          value={item.codigo}
                                        >
                                          {item.codigo}
                                          {" - "}
                                          {item.nombre}
                                        </option>
                                      ))}
                                    </select>

                                    <button
                                      type="button"
                                      className="btn-x"
                                      aria-label={`Quitar trabajador ${
                                        trabajadorIndex + 1
                                      } del servicio ${index + 1}`}
                                      onClick={() =>
                                        eliminarTrabajador(
                                          index,
                                          trabajadorIndex,
                                        )
                                      }
                                    >
                                      ×
                                    </button>
                                  </div>
                                ),
                              )}
                            </div>

                            <button
                              type="button"
                              className="btn-anadir"
                              onClick={() => añadirTrabajador(index)}
                            >
                              + Trabajador
                            </button>
                          </td>

                          <td className="col-acciones">
                            <div className="acciones-servicio">
                              <button
                                type="button"
                                className="btn-guardar-edicion"
                                onClick={() => setEditandoIndex(null)}
                              >
                                Listo
                              </button>

                              <button
                                type="button"
                                className="btn-eliminar-servicio"
                                onClick={() => eliminarServicio(index)}
                              >
                                Eliminar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    // =================================
                    // VISTA NORMAL
                    // =================================

                    return (
                      <tr
                        key={index}
                        className={tieneErrores ? "fila-con-error" : ""}
                      >
                        <td className="celda-casa">
                          <strong>
                            {servicio.casa.nombre || "Casa sin identificar"}
                          </strong>

                          {!servicio.casa.encontrada && (
                            <span className="mini-warning">
                              No registrada
                            </span>
                          )}
                        </td>

                        <td className="celda-hora">
                          <strong>
                            {formatearHora(servicio.hora_inicio)}
                          </strong>

                          {!servicio.hora_inicio && (
                            <span className="mini-warning">
                              Falta hora
                            </span>
                          )}
                        </td>

                        <td className="celda-hora">
                          <strong>{formatearHora(servicio.hora_fin)}</strong>

                          {!servicio.hora_fin && (
                            <span className="mini-warning">
                              Falta hora
                            </span>
                          )}
                        </td>

                        <td>
                          {servicio.trabajadores.length === 0 ? (
                            <span className="sin-asignar">Sin asignar</span>
                          ) : (
                            <div className="trabajadores-celda">
                              {servicio.trabajadores.map(
                                (trabajador, trabajadorIndex) => {
                                  const valido =
                                    trabajador.encontrado &&
                                    trabajador.trabajador;

                                  return (
                                    <span
                                      key={trabajadorIndex}
                                      className={
                                        valido
                                          ? "trabajador-tag"
                                          : "trabajador-tag trabajador-desconocido"
                                      }
                                      title={
                                        valido
                                          ? trabajador.trabajador.nombre
                                          : "Trabajador no registrado"
                                      }
                                    >
                                      {valido
                                        ? trabajador.trabajador.codigo
                                        : trabajador.codigo || "?"}
                                    </span>
                                  );
                                },
                              )}
                            </div>
                          )}
                        </td>

                        <td className="col-acciones">
                          <div className="acciones-servicio">
                            {!servicio.casa.encontrada && (
                              <button
                                type="button"
                                className="btn-anadir-casa"
                                onClick={() =>
                                  crearCasaDesdeRevision(index)
                                }
                                disabled={casaCreandoIndex === index}
                              >
                                {casaCreandoIndex === index
                                  ? "Añadiendo..."
                                  : "Añadir casa"}
                              </button>
                            )}

                            <button
                              type="button"
                              className="btn-anadir-casa btn-casa-manual"
                              onClick={() => abrirCasaManual(index)}
                            >
                              Escribir nombre
                            </button>

                            <button
                              type="button"
                              className="btn-editar"
                              onClick={() => setEditandoIndex(index)}
                            >
                              Editar
                            </button>

                            <button
                              type="button"
                              className="btn-eliminar-servicio"
                              onClick={() => eliminarServicio(index)}
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {resultado.servicios.length === 0 && (
                    <tr>
                      <td colSpan={5} className="tabla-servicios-vacia">
                        No hay servicios detectados. Añade una casa
                        manualmente en la última fila.
                      </td>
                    </tr>
                  )}

                  <tr className="fila-edicion fila-manual">
                    <td>
                      <label htmlFor="casa-manual">Añadir casa</label>

                      <select
                        id="casa-manual"
                        value={servicioManual.casa.datos?.id || ""}
                        onChange={(event) =>
                          actualizarServicioManual(
                            "casa",
                            event.target.value,
                          )
                        }
                      >
                        <option value="">Selecciona una casa...</option>

                        {casasActivas.map((casa) => (
                          <option key={casa.id} value={casa.id}>
                            {casa.nombre}
                          </option>
                        ))}
                      </select>

                      <div className="acciones-casa">
                        <button
                          type="button"
                          className="btn-anadir-casa btn-casa-manual"
                          onClick={() => abrirCasaManual("manual")}
                        >
                          Escribir nombre
                        </button>
                      </div>

                      <span className="manual-fecha">
                        Se guardará en la fecha seleccionada:{" "}
                        {formatearFecha(fecha)}
                      </span>
                    </td>

                    <td>
                      <label htmlFor="inicio-manual">Inicio</label>

                      <input
                        id="inicio-manual"
                        type="time"
                        value={servicioManual.hora_inicio}
                        onChange={(event) =>
                          actualizarServicioManual(
                            "hora_inicio",
                            event.target.value,
                          )
                        }
                      />
                    </td>

                    <td>
                      <label htmlFor="fin-manual">Fin</label>

                      <input
                        id="fin-manual"
                        type="time"
                        value={servicioManual.hora_fin}
                        onChange={(event) =>
                          actualizarServicioManual(
                            "hora_fin",
                            event.target.value,
                          )
                        }
                      />
                    </td>

                    <td>
                      <label>Trabajadores</label>

                      <div className="trabajadores-edicion">
                        {servicioManual.trabajadores.map(
                          (trabajador, trabajadorIndex) => (
                            <div
                              className="trabajador-edicion"
                              key={trabajadorIndex}
                            >
                              <select
                                aria-label={`Trabajador ${
                                  trabajadorIndex + 1
                                } del servicio manual`}
                                value={
                                  trabajador.encontrado &&
                                  trabajador.trabajador
                                    ? trabajador.trabajador.codigo
                                    : ""
                                }
                                onChange={(event) =>
                                  actualizarTrabajadorManual(
                                    trabajadorIndex,
                                    event.target.value,
                                  )
                                }
                              >
                                {!trabajador.encontrado && (
                                  <option value="">Sin seleccionar</option>
                                )}

                                {trabajadoresActivos.map((item) => (
                                  <option key={item.id} value={item.codigo}>
                                    {item.codigo}
                                    {" - "}
                                    {item.nombre}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                className="btn-x"
                                aria-label={`Quitar trabajador ${
                                  trabajadorIndex + 1
                                } del servicio manual`}
                                onClick={() =>
                                  eliminarTrabajadorManual(trabajadorIndex)
                                }
                              >
                                ×
                              </button>
                            </div>
                          ),
                        )}
                      </div>

                      <button
                        type="button"
                        className="btn-anadir"
                        onClick={añadirTrabajadorManual}
                      >
                        + Trabajador
                      </button>
                    </td>

                    <td className="col-acciones">
                      <div className="acciones-servicio">
                        <button
                          type="button"
                          className="btn-guardar-edicion"
                          onClick={agregarServicioManual}
                          disabled={!servicioManualTieneDatos(servicioManual)}
                        >
                          Añadir servicio
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}
        </div>
        )}

      {casaManualIndex !== null && (
        <div
          className="modal-overlay"
          role="presentation"
          onClick={cerrarCasaManual}
        >
          <form
            className="modal-casa"
            role="dialog"
            aria-modal="true"
            aria-labelledby="casa-manual-titulo"
            onClick={(event) => event.stopPropagation()}
            onSubmit={confirmarCasaManual}
          >
            <div className="modal-perfil-cabecera">
              <div>
                <h3 id="casa-manual-titulo">Añadir casa</h3>

                <p>
                  Escribe el nombre tal y como quieres que aparezca. Podrás
                  completar el resto de datos en Gestión → Casas.
                </p>
              </div>

              <button
                type="button"
                className="btn-cerrar-modal"
                aria-label="Cerrar"
                onClick={cerrarCasaManual}
                disabled={creandoCasaManual}
              >
                ×
              </button>
            </div>

            <label className="modal-casa-label" htmlFor="nombre-casa-manual">
              Nombre de la casa
            </label>

            <input
              id="nombre-casa-manual"
              className="modal-casa-input"
              type="text"
              value={nombreCasaManual}
              onChange={(event) => setNombreCasaManual(event.target.value)}
              placeholder="Ej. Bomar92 S.L"
              autoFocus
              disabled={creandoCasaManual}
            />

            {errorCasaManual && (
              <div className="error" role="alert">
                {errorCasaManual}
              </div>
            )}

            <div className="modal-casa-acciones">
              <button
                type="button"
                className="btn-secondary"
                onClick={cerrarCasaManual}
                disabled={creandoCasaManual}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="btn-primary"
                disabled={creandoCasaManual || !nombreCasaManual.trim()}
              >
                {creandoCasaManual ? "Añadiendo..." : "Añadir y asignar"}
              </button>
            </div>
          </form>
        </div>
      )}

      {trabajadorPerfil && (
        <div
          className="modal-overlay"
          role="presentation"
          onClick={cerrarPerfilTrabajador}
        >
          <div
            className="modal-perfil"
            role="dialog"
            aria-modal="true"
            aria-labelledby="perfil-titulo"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-perfil-cabecera">
              <div>
                <h3 id="perfil-titulo">
                  {nombreCompletoTrabajador(trabajadorPerfil)}
                </h3>

                <p>Código: {trabajadorPerfil.codigo}</p>
              </div>

              <button
                type="button"
                className="btn-cerrar-modal"
                aria-label="Cerrar perfil"
                onClick={cerrarPerfilTrabajador}
              >
                ×
              </button>
            </div>

            <div
              className="perfil-periodos"
              role="tablist"
              aria-label="Periodo del perfil"
            >
              {["dia", "semana", "mes"].map((periodo) => (
                <button
                  key={periodo}
                  type="button"
                  role="tab"
                  aria-selected={periodoPerfil === periodo}
                  className={`perfil-periodo ${
                    periodoPerfil === periodo ? "perfil-periodo-activo" : ""
                  }`}
                  onClick={() => setPeriodoPerfil(periodo)}
                >
                  {ETIQUETAS_PERIODO[periodo]}
                </button>
              ))}
            </div>

            <div className="perfil-controles">
              {periodoPerfil === "mes" ? (
                <>
                  <label htmlFor="mes-perfil">Mes</label>
                  <input
                    id="mes-perfil"
                    type="month"
                    value={mesPerfil}
                    onChange={(event) => setMesPerfil(event.target.value)}
                  />
                </>
              ) : (
                <>
                  <label htmlFor="fecha-perfil">Fecha</label>
                  <input
                    id="fecha-perfil"
                    type="date"
                    value={fechaPerfil}
                    onChange={(event) => setFechaPerfil(event.target.value)}
                  />
                </>
              )}

              {periodoPerfil === "semana" && (
                <span className="perfil-rango">
                  {formatearFecha(rangoPerfilActual.desde)} –{" "}
                  {formatearFecha(rangoPerfilActual.hasta)}
                </span>
              )}
            </div>

            {errorPerfil && <div className="error">{errorPerfil}</div>}

            {cargandoPerfil ? (
              <p className="gestion-vacio">Cargando perfil...</p>
            ) : perfilTrabajador ? (
              <>
                <div className="datos-referencia perfil-resumen">
                  <div className="dato-box">
                    <span>
                      {ETIQUETAS_HORAS_PERIODO[periodoPerfil]}
                    </span>
                    <strong>
                      {formatearMinutosTrabajados(
                        perfilTrabajador.total_minutos,
                      )}
                    </strong>
                  </div>

                  <div className="dato-box">
                    <span>Servicios</span>
                    <strong>{perfilTrabajador.total_servicios}</strong>
                  </div>

                  <div className="dato-box">
                    <span>Casas distintas</span>
                    <strong>{perfilTrabajador.casas_distintas}</strong>
                  </div>
                </div>

                <p className="perfil-nota">
                  Las horas son individuales: la duración total de cada casa se
                  reparte entre los trabajadores asignados. La casa conserva
                  siempre sus horas totales.
                </p>

                <div className="perfil-casas">
                  <h4>Casas realizadas</h4>

                  {casasPerfil.length === 0 ? (
                    <p className="gestion-vacio">
                      Sin casas en este periodo.
                    </p>
                  ) : (
                    <div className="perfil-casas-lista">
                      {casasPerfil.map((casa) => (
                        <span key={casa} className="perfil-casa-chip">
                          {casa}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="tabla-responsive">
                  <table className="tabla-datos tabla-perfil">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Casa</th>
                        <th>Horario</th>
                        <th>Duración</th>
                        <th>Otros trabajadores</th>
                      </tr>
                    </thead>

                    <tbody>
                      {perfilTrabajador.servicios.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="tabla-servicios-vacia">
                            Sin servicios en este periodo.
                          </td>
                        </tr>
                      ) : (
                        perfilTrabajador.servicios.map((servicio) => (
                          <tr key={servicio.id}>
                            <td className="celda-fecha">
                              {formatearFecha(servicio.fecha)}
                            </td>
                            <td>{servicio.casa}</td>
                            <td className="celda-horario">
                              {formatearHora(servicio.hora_inicio)} →{" "}
                              {formatearHora(servicio.hora_fin)}
                            </td>
                            <td>
                              {formatearMinutosTrabajados(
                                servicio.duracion_minutos,
                              )}

                              {servicio.num_trabajadores > 1 && (
                                <span className="editor-ayuda">
                                  de{" "}
                                  {formatearMinutosTrabajados(
                                    servicio.duracion_servicio_minutos,
                                  )}{" "}
                                  · {servicio.num_trabajadores} trabajadores
                                </span>
                              )}
                            </td>
                            <td>
                              {servicio.otros_trabajadores
                                .map((trabajador) => trabajador.codigo)
                                .join(", ") || "-"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
      {casaPerfil && (
        <div
          className="modal-overlay"
          role="presentation"
          onClick={cerrarPerfilCasa}
        >
          <div
            className="modal-perfil"
            role="dialog"
            aria-modal="true"
            aria-labelledby="perfil-casa-titulo"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-perfil-cabecera">
              <div>
                <h3 id="perfil-casa-titulo">{casaPerfil.nombre}</h3>

                <p>
                  {[casaPerfil.direccion, casaPerfil.poblacion]
                    .filter(Boolean)
                    .join(" · ") || "Sin dirección registrada"}
                </p>
              </div>

              <button
                type="button"
                className="btn-cerrar-modal"
                aria-label="Cerrar perfil"
                onClick={cerrarPerfilCasa}
              >
                ×
              </button>
            </div>

            <div
              className="perfil-periodos"
              role="tablist"
              aria-label="Periodo del perfil de la casa"
            >
              {["dia", "semana", "mes"].map((periodo) => (
                <button
                  key={periodo}
                  type="button"
                  role="tab"
                  aria-selected={periodoPerfilCasa === periodo}
                  className={`perfil-periodo ${
                    periodoPerfilCasa === periodo
                      ? "perfil-periodo-activo"
                      : ""
                  }`}
                  onClick={() => setPeriodoPerfilCasa(periodo)}
                >
                  {ETIQUETAS_PERIODO[periodo]}
                </button>
              ))}
            </div>

            <div className="perfil-controles">
              {periodoPerfilCasa === "mes" ? (
                <>
                  <label htmlFor="mes-perfil-casa">Mes</label>
                  <input
                    id="mes-perfil-casa"
                    type="month"
                    value={mesPerfilCasa}
                    onChange={(event) => setMesPerfilCasa(event.target.value)}
                  />
                </>
              ) : (
                <>
                  <label htmlFor="fecha-perfil-casa">Fecha</label>
                  <input
                    id="fecha-perfil-casa"
                    type="date"
                    value={fechaPerfilCasa}
                    onChange={(event) =>
                      setFechaPerfilCasa(event.target.value)
                    }
                  />
                </>
              )}

              {periodoPerfilCasa === "semana" && (
                <span className="perfil-rango">
                  {formatearFecha(rangoPerfilCasaActual.desde)} –{" "}
                  {formatearFecha(rangoPerfilCasaActual.hasta)}
                </span>
              )}
            </div>

            {errorPerfilCasa && <div className="error">{errorPerfilCasa}</div>}

            {cargandoPerfilCasa ? (
              <p className="gestion-vacio">Cargando perfil...</p>
            ) : perfilCasa ? (
              <>
                <div className="datos-referencia perfil-resumen">
                  <div className="dato-box">
                    <span>
                      {ETIQUETAS_HORAS_PERIODO[periodoPerfilCasa]}
                    </span>
                    <strong>
                      {formatearMinutosTrabajados(perfilCasa.total_minutos)}
                    </strong>
                  </div>

                  <div className="dato-box">
                    <span>Servicios</span>
                    <strong>{perfilCasa.total_servicios}</strong>
                  </div>

                  <div className="dato-box">
                    <span>Trabajadores distintos</span>
                    <strong>{perfilCasa.trabajadores_distintos}</strong>
                  </div>

                  <div className="dato-box">
                    <span>Horas históricas</span>
                    <strong>
                      {formatearMinutosTrabajados(
                        perfilCasa.total_minutos_historico,
                      )}
                    </strong>
                  </div>
                </div>

                <p className="perfil-nota">
                  Las horas de la casa son su duración total de trabajo (
                  {formatearMinutosTrabajados(
                    perfilCasa.casa?.duracion_minutos || 0,
                  )}{" "}
                  por servicio) y no cambian con el número de trabajadores.
                  Cada trabajador suma su parte: esa duración repartida entre
                  los asignados. Si la casa no tiene duración registrada, se usa
                  el horario como respaldo.
                </p>

                <div className="tabla-responsive">
                  <table className="tabla-datos tabla-perfil">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Horario</th>
                        <th>Duración</th>
                        <th>Trabajadores</th>
                      </tr>
                    </thead>

                    <tbody>
                      {perfilCasa.servicios.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="tabla-servicios-vacia">
                            Sin servicios en este periodo.
                          </td>
                        </tr>
                      ) : (
                        perfilCasa.servicios.map((servicio) => (
                          <tr key={servicio.id}>
                            <td className="celda-fecha">
                              {formatearFecha(servicio.fecha)}
                            </td>
                            <td className="celda-horario">
                              {formatearHora(servicio.hora_inicio)} →{" "}
                              {formatearHora(servicio.hora_fin)}
                            </td>
                            <td>
                              {formatearMinutosTrabajados(
                                servicio.duracion_minutos,
                              )}

                              {servicio.num_trabajadores > 0 && (
                                <span className="editor-ayuda">
                                  {formatearHorasPorTrabajador(
                                    servicio.duracion_minutos,
                                    servicio.num_trabajadores,
                                  )}{" "}
                                  por trabajador · {servicio.num_trabajadores}{" "}
                                  {servicio.num_trabajadores === 1
                                    ? "trabajador"
                                    : "trabajadores"}
                                </span>
                              )}
                            </td>
                            <td>
                              {servicio.trabajadores
                                .map((trabajador) => trabajador.codigo)
                                .join(", ") || "-"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}

function Layout() {
  const location = useLocation();

  return (
    <div className="app">
      <header className="header">
        <div className="header-content">
          <div className="header-brand">
            <h1>Claudia Netella</h1>
            <span className="header-etiqueta">Gestor de Horarios</span>
          </div>

          <nav className="app-nav" aria-label="Secciones">
            <Link
              to="/horarios"
              className={
                location.pathname.startsWith("/horarios")
                  ? "btn-primary"
                  : "btn-secondary"
              }
            >
              Horarios
            </Link>
            <Link
              to="/gestion"
              className={
                location.pathname.startsWith("/gestion")
                  ? "btn-primary"
                  : "btn-secondary"
              }
            >
              Gestión
            </Link>
            <Link
              to="/historial"
              className={
                location.pathname.startsWith("/historial")
                  ? "btn-primary"
                  : "btn-secondary"
              }
            >
              Historial
            </Link>
            <Link
              to="/copias"
              className={
                location.pathname.startsWith("/copias")
                  ? "btn-primary"
                  : "btn-secondary"
              }
            >
              Copias de seguridad
            </Link>
          </nav>
        </div>
      </header>

      <main className="container">
        <Outlet />
      </main>
    </div>
  );
}

function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/horarios" replace />} />
        <Route path="/horarios" element={<HorariosView />} />
        <Route path="/gestion" element={<HorariosView />} />
        <Route path="/historial" element={<HorariosView />} />
        <Route path="/copias" element={<BackupView />} />
        <Route path="/trabajadores" element={<TrabajadoresView />} />
        <Route path="/trabajadores/:id" element={<TrabajadoresView />} />
        <Route path="/facturas" element={<FacturasView />} />
        <Route path="/facturas/casas/:id" element={<FacturasView />} />
        <Route path="/facturas/:id" element={<FacturaDetalleView />} />
        <Route path="*" element={<Navigate to="/horarios" replace />} />
      </Route>
    </Routes>
  );
}

export default App;
