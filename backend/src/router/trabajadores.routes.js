const express = require("express");
const db = require("../config/db");
const {
  minutosCasa,
  repartirMinutosEntreTrabajadores,
} = require("../services/horas.service");

const router = express.Router();

const CAMPOS_TEXTO_TRABAJADOR = [
    ["apellidos", 150],
    ["contacto", 20],
    ["direccion", 255],
    ["poblacion", 100]
];

function textoOpcionalTrabajador(valor, maximo) {
    if (valor === null || valor === undefined) return { valor: null };

    const limpio = String(valor).trim();
    if (!limpio) return { valor: null };

    if (limpio.length > maximo) {
        return { error: `no puede superar ${maximo} caracteres` };
    }

    return { valor: limpio };
}

function datosPendientesTrabajador(datos) {
    return CAMPOS_TEXTO_TRABAJADOR.some(([campo]) => !datos[campo]) ? 1 : 0;
}

function normalizarTrabajador(body) {
    const nombre = textoOpcionalTrabajador(body.nombre, 100);
    const codigo = textoOpcionalTrabajador(body.codigo, 10);

    if (!nombre.valor || !codigo.valor) {
        return { error: "El nombre y el código son obligatorios" };
    }

    const datos = {
        nombre: nombre.valor,
        codigo: codigo.valor.toUpperCase()
    };

    for (const [campo, maximo] of CAMPOS_TEXTO_TRABAJADOR) {
        const resultado = textoOpcionalTrabajador(body[campo], maximo);

        if (resultado.error) {
            return { error: `${campo}: ${resultado.error}` };
        }

        datos[campo] = resultado.valor;
    }

    datos.datos_pendientes = datosPendientesTrabajador(datos);

    return { datos };
}


// GET /api/trabajadores
// Obtener todos los trabajadores
router.get("/", async (req, res) => {
    try {
        const [trabajadores] = await db.query(`
            SELECT
                id,
                nombre,
                apellidos,
                codigo,
                contacto,
                direccion,
                poblacion,
                datos_pendientes,
                activo,
                fecha_creacion,
                fecha_actualizacion
            FROM trabajadores
            ORDER BY nombre ASC
        `);

        res.json({
            ok: true,
            trabajadores
        });

    } catch (error) {
        console.error("Error obteniendo trabajadores:", error);

        res.status(500).json({
            ok: false,
            error: "Error obteniendo trabajadores"
        });
    }
});
// POST /api/trabajadores
// Crear un nuevo trabajador
router.post("/", async (req, res) => {
    try {
        const validacion = normalizarTrabajador(req.body);

        if (validacion.error) {
            return res.status(400).json({
                ok: false,
                error: validacion.error
            });
        }

        const datos = validacion.datos;

        const [resultado] = await db.query(
            `
            INSERT INTO trabajadores (
                nombre,
                apellidos,
                codigo,
                contacto,
                direccion,
                poblacion,
                datos_pendientes
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            `,
            [
                datos.nombre,
                datos.apellidos,
                datos.codigo,
                datos.contacto,
                datos.direccion,
                datos.poblacion,
                datos.datos_pendientes
            ]
        );

        res.status(201).json({
            ok: true,
            mensaje: "Trabajador creado correctamente",
            trabajador: {
                id: resultado.insertId,
                ...datos,
                activo: 1
            }
        });

    } catch (error) {
        console.error("Error creando trabajador:", error);

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                ok: false,
                error: "Ese código de trabajador ya existe"
            });
        }

        res.status(500).json({
            ok: false,
            error: "Error creando trabajador"
        });
    }
});

// PUT /api/trabajadores/:id
// Actualizar nombre y código sin borrar historial
router.put("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const validacion = normalizarTrabajador(req.body);

        if (validacion.error) {
            return res.status(400).json({
                ok: false,
                error: validacion.error
            });
        }

        const datos = validacion.datos;

        const [existe] = await db.query(
            "SELECT id FROM trabajadores WHERE id = ?",
            [id]
        );

        if (existe.length === 0) {
            return res.status(404).json({
                ok: false,
                error: "Trabajador no encontrado"
            });
        }

        await db.query(
            `
            UPDATE trabajadores
            SET
                nombre = ?,
                apellidos = ?,
                codigo = ?,
                contacto = ?,
                direccion = ?,
                poblacion = ?,
                datos_pendientes = ?
            WHERE id = ?
            `,
            [
                datos.nombre,
                datos.apellidos,
                datos.codigo,
                datos.contacto,
                datos.direccion,
                datos.poblacion,
                datos.datos_pendientes,
                id
            ]
        );

        res.json({
            ok: true,
            mensaje: "Trabajador actualizado correctamente"
        });

    } catch (error) {
        console.error("Error actualizando trabajador:", error);

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                ok: false,
                error: "Ese código de trabajador ya existe"
            });
        }

        res.status(500).json({
            ok: false,
            error: "Error actualizando trabajador"
        });
    }
});

// PATCH /api/trabajadores/:id/activo
// Activar o desactivar sin eliminar datos históricos
router.patch("/:id/activo", async (req, res) => {
    try {
        const { id } = req.params;
        const { activo } = req.body;

        if (typeof activo !== "boolean") {
            return res.status(400).json({
                ok: false,
                error: "El campo activo debe ser verdadero o falso"
            });
        }

        const [resultado] = await db.query(
            `
            UPDATE trabajadores
            SET activo = ?
            WHERE id = ?
            `,
            [activo, id]
        );

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                ok: false,
                error: "Trabajador no encontrado"
            });
        }

        res.json({
            ok: true,
            mensaje: activo ? "Trabajador activado correctamente" : "Trabajador desactivado correctamente"
        });

    } catch (error) {
        console.error("Error cambiando estado de trabajador:", error);

        res.status(500).json({
            ok: false,
            error: "Error cambiando estado de trabajador"
        });
    }
});

// GET /api/trabajadores/resumen-diario?fecha=YYYY-MM-DD
// Las horas de cada trabajador son su parte del servicio: la duración real
// de la casa repartida entre los trabajadores asignados. La suma de todas
// las horas individuales coincide con las horas totales de las casas del día.
router.get("/resumen-diario", async (req, res) => {
  try {
    const hoy = new Date();
    const fecha =
      req.query.fecha ||
      `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;

    const [trabajadores] = await db.query(
      `
      SELECT
        t.id,
        t.nombre,
        t.codigo,
        t.activo
      FROM trabajadores t
      WHERE t.activo = TRUE
      ORDER BY t.nombre ASC
      `,
    );

    const [asignaciones] = await db.query(
      `
      SELECT
        h.id AS horario_id,
        h.hora_inicio,
        h.hora_fin,
        c.duracion_minutos AS casa_duracion_minutos,
        ht.trabajador_id
      FROM horarios h
      INNER JOIN dias d ON d.id = h.dia_id
      INNER JOIN casas c ON c.id = h.casa_id
      INNER JOIN horario_trabajadores ht ON ht.horario_id = h.id
      WHERE d.fecha = ?
      `,
      [fecha],
    );

    // Un servicio puede tener varios trabajadores: las horas de la casa son
    // siempre su duración registrada y se reparten entre los asignados.
    const porHorario = new Map();

    for (const fila of asignaciones) {
      if (!porHorario.has(fila.horario_id)) {
        porHorario.set(fila.horario_id, {
          minutos: minutosCasa(
            fila.casa_duracion_minutos,
            fila.hora_inicio,
            fila.hora_fin,
          ),
          trabajadores: [],
        });
      }

      porHorario
        .get(fila.horario_id)
        .trabajadores.push(Number(fila.trabajador_id));
    }

    const minutosPorTrabajador = new Map();

    for (const servicio of porHorario.values()) {
      const reparto = repartirMinutosEntreTrabajadores(
        servicio.minutos,
        servicio.trabajadores,
      );

      for (const [trabajadorId, minutos] of reparto) {
        minutosPorTrabajador.set(
          trabajadorId,
          (minutosPorTrabajador.get(trabajadorId) || 0) + minutos,
        );
      }
    }

    res.json({
      ok: true,
      fecha,
      trabajadores: trabajadores.map((trabajador) => ({
        ...trabajador,
        minutos_trabajados: minutosPorTrabajador.get(Number(trabajador.id)) || 0,
      })),
    });
  } catch (error) {
    console.error("Error obteniendo resumen diario:", error);
    res.status(500).json({
      ok: false,
      error: "Error obteniendo resumen diario",
    });
  }
});

// GET /api/trabajadores/:id/perfil?mes=&anio=&desde=&hasta=
router.get("/:id/perfil", async (req, res) => {
  try {
    const { id } = req.params;
    const { mes, anio, desde, hasta } = req.query;

    const [trabajadores] = await db.query(
      `
      SELECT id, nombre, codigo, activo, fecha_creacion, fecha_actualizacion
      FROM trabajadores
      WHERE id = ?
      `,
      [id],
    );

    if (trabajadores.length === 0) {
      return res.status(404).json({
        ok: false,
        error: "Trabajador no encontrado",
      });
    }

    const trabajador = trabajadores[0];

    let where = "ht.trabajador_id = ?";
    const params = [id];

    if (desde && hasta) {
      where += " AND d.fecha BETWEEN ? AND ?";
      params.push(desde, hasta);
    } else if (mes && anio) {
      where += " AND MONTH(d.fecha) = ? AND YEAR(d.fecha) = ?";
      params.push(Number(mes), Number(anio));
    }

    const [servicios] = await db.query(
      `
      SELECT
        h.id,
        d.fecha,
        c.id AS casa_id,
        c.nombre AS casa,
        c.duracion_minutos AS casa_duracion_minutos,
        h.hora_inicio,
        h.hora_fin
      FROM horarios h
      INNER JOIN dias d ON d.id = h.dia_id
      INNER JOIN casas c ON c.id = h.casa_id
      INNER JOIN horario_trabajadores ht ON ht.horario_id = h.id
      WHERE ${where}
      ORDER BY d.fecha DESC, h.hora_inicio ASC
      `,
      params,
    );

    const ids = servicios.map((servicio) => servicio.id);
    const asignadosPorHorario = new Map();

    if (ids.length > 0) {
      const [asignados] = await db.query(
        `
        SELECT ht.horario_id, t.id, t.nombre, t.codigo
        FROM horario_trabajadores ht
        INNER JOIN trabajadores t ON t.id = ht.trabajador_id
        WHERE ht.horario_id IN (?)
        ORDER BY ht.horario_id ASC, t.id ASC
        `,
        [ids],
      );

      for (const fila of asignados) {
        if (!asignadosPorHorario.has(fila.horario_id)) {
          asignadosPorHorario.set(fila.horario_id, []);
        }

        asignadosPorHorario.get(fila.horario_id).push({
          id: fila.id,
          nombre: fila.nombre,
          codigo: fila.codigo,
        });
      }
    }

    // El perfil es del trabajador: sus horas son su parte de la casa
    // (la duración total de la vivienda repartida entre los asignados).
    const serviciosMapeados = servicios.map((servicio) => {
      const asignados = asignadosPorHorario.get(servicio.id) || [];
      const minutosServicio = minutosCasa(
        servicio.casa_duracion_minutos,
        servicio.hora_inicio,
        servicio.hora_fin,
      );
      const reparto = repartirMinutosEntreTrabajadores(
        minutosServicio,
        asignados,
      );

      return {
        id: servicio.id,
        fecha: servicio.fecha,
        casa_id: servicio.casa_id,
        casa: servicio.casa,
        hora_inicio: servicio.hora_inicio,
        hora_fin: servicio.hora_fin,
        duracion_minutos: reparto.get(Number(id)) || 0,
        duracion_servicio_minutos: minutosServicio,
        num_trabajadores: asignados.length,
        otros_trabajadores: asignados.filter(
          (trabajador) => Number(trabajador.id) !== Number(id),
        ),
      };
    });

    const totalMinutos = serviciosMapeados.reduce(
      (acumulado, servicio) => acumulado + servicio.duracion_minutos,
      0,
    );

    const casasDistintas = new Set(
      serviciosMapeados.map((servicio) => servicio.casa_id),
    ).size;

    res.json({
      ok: true,
      trabajador,
      total_minutos: totalMinutos,
      total_servicios: serviciosMapeados.length,
      casas_distintas: casasDistintas,
      servicios: serviciosMapeados,
    });
  } catch (error) {
    console.error("Error obteniendo perfil de trabajador:", error);
    res.status(500).json({
      ok: false,
      error: "Error obteniendo perfil de trabajador",
    });
  }
});

module.exports = router;
