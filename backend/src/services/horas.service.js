/**
 * Cálculo y reparto de las horas de un servicio.
 *
 * Modelo de horas (único para toda la aplicación):
 *
 *  - Horas de la casa: `casas.duracion_minutos`. Es el trabajo total que
 *    necesita la vivienda y NO depende del número de trabajadores: una casa
 *    de 8 h son 8 h tanto si van 2 personas como si van 4.
 *  - Horas individuales: las horas de la casa repartidas entre los
 *    trabajadores asignados:
 *
 *        minutos_individuales = minutos_casa / nº trabajadores
 *
 *    Ejemplo: casa de 8 h con 4 trabajadores -> 2 h cada uno; con 2
 *    trabajadores -> 4 h cada uno; la casa sigue siendo 8 h.
 *  - La suma de las horas individuales coincide siempre con las horas de
 *    la casa. No se duplican horas al sumar trabajadores.
 *
 * El horario (`hora_inicio` → `hora_fin`) es la planificación de la visita.
 * Solo se usa como respaldo si la casa no tiene duración registrada, para no
 * dejar el servicio sin horas.
 *
 * Se trabaja siempre con minutos enteros para no perder tiempo por
 * redondeos. Cuando la división no es exacta, el resto se reparte minuto a
 * minuto entre los primeros trabajadores (orden por id ascendente), de forma
 * determinista: los mismos datos producen siempre el mismo reparto.
 */

const MINUTOS_POR_DIA = 1440;

// "09:30", "09:30:00" o un DATE de MySQL -> minutos desde las 00:00.
function minutosDelDia(hora) {
  if (hora === null || hora === undefined || hora === "") {
    return null;
  }

  const [horas, minutos] = String(hora)
    .split(" ")
    .pop()
    .slice(0, 5)
    .split(":")
    .map(Number);

  if (!Number.isFinite(horas) || !Number.isFinite(minutos)) {
    return null;
  }

  return horas * 60 + minutos;
}

/**
 * Minutos reales de un servicio. Si `hora_fin` es anterior a `hora_inicio`
 * se entiende que el servicio termina al día siguiente.
 */
function calcularMinutosServicio(horaInicio, horaFin) {
  const inicio = minutosDelDia(horaInicio);
  const fin = minutosDelDia(horaFin);

  if (inicio === null || fin === null) {
    return 0;
  }

  let minutos = fin - inicio;

  if (minutos < 0) {
    minutos += MINUTOS_POR_DIA;
  }

  return Math.max(0, minutos);
}

function normalizarEntero(valor) {
  const numero = Math.trunc(Number(valor));

  return Number.isFinite(numero) && numero > 0 ? numero : 0;
}

/**
 * Minutos totales de la casa en un servicio.
 *
 * La duración registrada en la casa (`casas.duracion_minutos`) es la fuente
 * de verdad: es el trabajo total y no se multiplica ni se divide por el
 * número de trabajadores. Si la casa no tiene duración (null o 0), se usa el
 * horario del servicio como respaldo para no perder las horas.
 */
function minutosCasa(duracionMinutosCasa, horaInicio, horaFin) {
  const base = normalizarEntero(duracionMinutosCasa);

  return base > 0 ? base : calcularMinutosServicio(horaInicio, horaFin);
}

/**
 * Reparte `minutos` entre `numeroTrabajadores` de forma exacta.
 *
 * Devuelve un array de minutos enteros cuya suma es exactamente `minutos`.
 * Si no hay trabajadores devuelve `[]` (nunca se divide entre cero).
 *
 * Ejemplos:
 *   360 min / 1 -> [360]
 *   360 min / 2 -> [180, 180]
 *   360 min / 3 -> [120, 120, 120]
 *   360 min / 4 -> [90, 90, 90, 90]
 *   300 min / 3 -> [100, 100, 100]
 *   100 min / 3 -> [34, 33, 33]
 */
function repartirMinutos(minutos, numeroTrabajadores) {
  const total = Math.trunc(Number(minutos));
  const trabajadores = normalizarEntero(numeroTrabajadores);

  if (!Number.isFinite(total) || total <= 0 || trabajadores === 0) {
    return [];
  }

  const base = Math.floor(total / trabajadores);
  const resto = total % trabajadores;

  return Array.from(
    { length: trabajadores },
    (_, indice) => base + (indice < resto ? 1 : 0),
  );
}

function idTrabajador(trabajador) {
  const valor =
    trabajador !== null && typeof trabajador === "object"
      ? trabajador.id
      : trabajador;

  const numero = Number(valor);

  return Number.isFinite(numero) ? numero : null;
}

/**
 * Reparte los minutos de un servicio entre sus trabajadores.
 *
 * Acepta una lista de ids o de objetos con `id`. Devuelve un `Map` de
 * id -> minutos. El orden del reparto es por id ascendente para que sea
 * estable entre consultas.
 */
function repartirMinutosEntreTrabajadores(minutos, trabajadores) {
  if (!Array.isArray(trabajadores)) {
    return new Map();
  }

  const ids = [
    ...new Set(trabajadores.map(idTrabajador).filter((id) => id !== null)),
  ].sort((a, b) => a - b);

  const partes = repartirMinutos(minutos, ids.length);

  return new Map(ids.map((id, indice) => [id, partes[indice]]));
}

/**
 * Minutos de un trabajador concreto dentro de un servicio.
 * Si el trabajador no está asignado devuelve `0`.
 */
function minutosDeTrabajador(minutos, trabajadores, trabajadorId) {
  const id = idTrabajador(trabajadorId);

  if (id === null) {
    return 0;
  }

  return repartirMinutosEntreTrabajadores(minutos, trabajadores).get(id) || 0;
}

module.exports = {
  MINUTOS_POR_DIA,
  calcularMinutosServicio,
  minutosCasa,
  repartirMinutos,
  repartirMinutosEntreTrabajadores,
  minutosDeTrabajador,
};
