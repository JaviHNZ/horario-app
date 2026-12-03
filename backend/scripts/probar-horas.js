#!/usr/bin/env node
"use strict";

/**
 * Pruebas del cálculo de horas (casas y trabajadores).
 *
 * Uso:
 *   npm test                 (desde backend/)
 *   node scripts/probar-horas.js
 *
 * Comprueba:
 *  1. La tabla de reparto exigida (6 h, 5 h y 8 h con 1-4 trabajadores).
 *  2. Invariantes del reparto (suma exacta, sin división entre cero,
 *     reparto determinista y resto en minutos).
 *  3. Los datos reales de la base: cada servicio reparte las horas de su casa
 *     entre los trabajadores y la suma de horas individuales coincide con las
 *     horas de las casas.
 *
 * Modelo: las horas de la casa salen de `casas.duracion_minutos` (trabajo
 * total, no depende de los trabajadores). El horario solo se usa si la casa
 * no tiene duración registrada.
 *
 * Es de solo lectura: no modifica ni guarda nada en la base de datos.
 */

require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const assert = require("node:assert/strict");

const db = require("../src/config/db");
const {
  calcularMinutosServicio,
  minutosCasa,
  repartirMinutos,
  repartirMinutosEntreTrabajadores,
} = require("../src/services/horas.service");
const { obtenerSnapshot } = require("../src/services/backup.service");

const resultados = [];

function comprobar(nombre, funcion) {
  try {
    funcion();
    resultados.push({ nombre, ok: true, detalle: "" });
  } catch (error) {
    resultados.push({ nombre, ok: false, detalle: error.message });
  }
}

async function comprobarAsync(nombre, funcion) {
  try {
    await funcion();
    resultados.push({ nombre, ok: true, detalle: "" });
  } catch (error) {
    resultados.push({ nombre, ok: false, detalle: error.message });
  }
}

const suma = (valores) => valores.reduce((total, valor) => total + valor, 0);

function minutosATexto(minutos) {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;

  if (horas === 0) {
    return `${resto} min`;
  }

  if (resto === 0) {
    return `${horas} h`;
  }

  return `${horas} h ${resto} min`;
}

// ============================================
// 1. TABLA DE CASOS
// ============================================

const CASOS = [
  { minutos: 360, trabajadores: 1, esperado: [360], texto: "6 h / 1 trabajador" },
  { minutos: 360, trabajadores: 2, esperado: [180, 180], texto: "6 h / 2 trabajadores" },
  { minutos: 360, trabajadores: 3, esperado: [120, 120, 120], texto: "6 h / 3 trabajadores" },
  { minutos: 360, trabajadores: 4, esperado: [90, 90, 90, 90], texto: "6 h / 4 trabajadores" },
  { minutos: 300, trabajadores: 2, esperado: [150, 150], texto: "5 h / 2 trabajadores" },
  { minutos: 300, trabajadores: 3, esperado: [100, 100, 100], texto: "5 h / 3 trabajadores" },
  { minutos: 480, trabajadores: 2, esperado: [240, 240], texto: "8 h / 2 trabajadores" },
  { minutos: 480, trabajadores: 4, esperado: [120, 120, 120, 120], texto: "8 h / 4 trabajadores" },
];

for (const caso of CASOS) {
  comprobar(caso.texto, () => {
    assert.deepEqual(repartirMinutos(caso.minutos, caso.trabajadores), caso.esperado);
    assert.equal(caso.minutos, suma(caso.esperado));
  });
}

// ============================================
// 2. INVARIANTES
// ============================================

comprobar("Sin trabajadores no se divide entre cero", () => {
  assert.deepEqual(repartirMinutos(360, 0), []);
  assert.deepEqual(repartirMinutosEntreTrabajadores(360, []), new Map());
});

comprobar("Duración cero o sin horas devuelve cero", () => {
  assert.equal(calcularMinutosServicio("", ""), 0);
  assert.equal(calcularMinutosServicio(null, null), 0);
  assert.deepEqual(repartirMinutos(360, -2), []);
  assert.deepEqual(repartirMinutos(0, 3), []);
});

comprobar("El reparto no pierde minutos (1 a 24 trabajadores)", () => {
  for (let minutos = 1; minutos <= 600; minutos += 7) {
    for (let trabajadores = 1; trabajadores <= 24; trabajadores += 1) {
      const partes = repartirMinutos(minutos, trabajadores);

      assert.equal(partes.length, trabajadores);
      assert.equal(suma(partes), minutos, `${minutos} min / ${trabajadores}`);

      const diferencia = Math.max(...partes) - Math.min(...partes);
      assert.ok(diferencia <= 1, "el reparto no puede diferir en más de 1 minuto");
    }
  }
});

comprobar("El resto va a los primeros ids y el reparto es estable", () => {
  // 100 min entre 3: 34 + 33 + 33.
  assert.deepEqual(repartirMinutos(100, 3), [34, 33, 33]);

  const reparto = repartirMinutosEntreTrabajadores(100, [9, 2, 5]);

  assert.deepEqual([...reparto.keys()], [2, 5, 9]);
  assert.equal(reparto.get(2), 34);
  assert.equal(reparto.get(5), 33);
  assert.equal(reparto.get(9), 33);
  assert.equal(suma([...reparto.values()]), 100);
});

comprobar("Servicio que cruza medianoche", () => {
  assert.equal(calcularMinutosServicio("22:00", "02:00"), 240);
  assert.equal(calcularMinutosServicio("09:00", "13:30"), 270);
});

comprobar("La duración de la casa manda sobre el horario", () => {
  // SKILLMAN: 8 h de casa, aunque el horario sea de 15:00 a 17:00.
  assert.equal(minutosCasa(480, "15:00", "17:00"), 480);
  // Sin duración registrada, el horario es el respaldo.
  assert.equal(minutosCasa(null, "15:00", "17:00"), 120);
  assert.equal(minutosCasa(0, "15:00", "17:00"), 120);
});

comprobar("La casa mantiene sus horas al cambiar el número de trabajadores", () => {
  const casa = 480; // 8 h

  assert.deepEqual(repartirMinutos(casa, 4), [120, 120, 120, 120]);
  assert.deepEqual(repartirMinutos(casa, 2), [240, 240]);
  assert.equal(suma(repartirMinutos(casa, 4)), casa);
  assert.equal(suma(repartirMinutos(casa, 2)), casa);
});

// ============================================
// 3. DATOS REALES (solo lectura)
// ============================================

async function probarBaseDeDatos() {
  const snapshot = await obtenerSnapshot();

  await comprobarAsync("Cada servicio reparte exactamente sus minutos", () => {
    for (const servicio of snapshot.servicios) {
      if (servicio.trabajadores.length === 0) {
        continue;
      }

      const partes = [...servicio.minutosPorTrabajador.values()];

      assert.equal(
        suma(partes),
        servicio.minutos,
        `servicio ${servicio.id}: ${suma(partes)} != ${servicio.minutos}`,
      );
    }
  });

  await comprobarAsync("Sin trabajadores asignados no hay horas individuales", () => {
    for (const servicio of snapshot.servicios) {
      if (servicio.trabajadores.length === 0) {
        assert.deepEqual([...servicio.minutosPorTrabajador.values()], []);
      }
    }
  });

  await comprobarAsync(
    "La suma de horas individuales coincide con las horas de las casas",
    () => {
      // Los servicios sin trabajadores conservan las horas de la casa pero
      // no generan horas individuales (nunca se divide entre cero).
      const totalCasasConTrabajadores = snapshot.servicios.reduce(
        (total, servicio) =>
          servicio.trabajadores.length > 0 ? total + servicio.minutos : total,
        0,
      );

      assert.equal(
        snapshot.totalMinutosIndividuales,
        totalCasasConTrabajadores,
      );
    },
  );

  await comprobarAsync("Cada trabajador suma solo su parte de cada servicio", () => {
    for (const servicio of snapshot.servicios) {
      const trabajadores = servicio.trabajadores.length;

      if (trabajadores === 0) {
        continue;
      }

      const base = Math.floor(servicio.minutos / trabajadores);
      const resto = servicio.minutos % trabajadores;

      const idsOrdenados = servicio.trabajadores
        .map((trabajador) => Number(trabajador.id))
        .sort((a, b) => a - b);

      idsOrdenados.forEach((id, indice) => {
        const esperado = base + (indice < resto ? 1 : 0);

        assert.equal(
          servicio.minutosPorTrabajador.get(id),
          esperado,
          `servicio ${servicio.id}, trabajador ${id}`,
        );
      });
    }
  });

  await comprobarAsync("Las casas no cambian sus horas al añadir trabajadores", async () => {
    const [filas] = await db.query(
      `
      SELECT
        h.id,
        h.hora_inicio,
        h.hora_fin,
        c.duracion_minutos AS casa_duracion_minutos,
        COUNT(ht.trabajador_id) AS trabajadores
      FROM horarios h
      INNER JOIN casas c ON c.id = h.casa_id
      LEFT JOIN horario_trabajadores ht ON ht.horario_id = h.id
      GROUP BY
        h.id,
        h.hora_inicio,
        h.hora_fin,
        c.duracion_minutos
      `,
    );

    const conVarios = filas.filter((fila) => Number(fila.trabajadores) > 1);

    for (const fila of filas) {
      const minutos = minutosCasa(
        fila.casa_duracion_minutos,
        fila.hora_inicio,
        fila.hora_fin,
      );

      // Si la casa tiene duración, el total es exactamente esa duración,
      // independientemente de los trabajadores.
      if (Number(fila.casa_duracion_minutos) > 0) {
        assert.equal(minutos, Number(fila.casa_duracion_minutos));
      }
    }

    for (const fila of conVarios) {
      const minutos = minutosCasa(
        fila.casa_duracion_minutos,
        fila.hora_inicio,
        fila.hora_fin,
      );
      const partes = repartirMinutos(minutos, Number(fila.trabajadores));

      // La casa conserva sus horas; cada trabajador tiene su parte.
      assert.equal(suma(partes), minutos);
      assert.ok(partes.every((parte) => parte < minutos || partes.length === 1));
    }

    console.log(
      `   Servicios revisados: ${filas.length} (${conVarios.length} con varios trabajadores)`,
    );
  });

  return snapshot;
}

// ============================================
// EJECUCIÓN
// ============================================

(async () => {
  console.log("Pruebas de reparto de horas\n");

  let snapshot = null;

  try {
    snapshot = await probarBaseDeDatos();
  } catch (error) {
    resultados.push({
      nombre: "Conexión con la base de datos",
      ok: false,
      detalle: error.message,
    });
  }

  console.log("Casos de la especificación:");
  for (const caso of CASOS) {
    console.log(
      `  ${caso.texto.padEnd(28)} -> ${caso.esperado
        .map(minutosATexto)
        .join(" + ")}`,
    );
  }

  console.log("\nResultados:");

  for (const resultado of resultados) {
    console.log(
      `  ${resultado.ok ? "OK  " : "FALLO"} ${resultado.nombre}${
        resultado.detalle ? ` -> ${resultado.detalle}` : ""
      }`,
    );
  }

  const fallos = resultados.filter((resultado) => !resultado.ok);
  const ok = resultados.length - fallos.length;

  console.log(
    `\n${ok}/${resultados.length} comprobaciones correctas` +
      (snapshot
        ? ` · servicios: ${snapshot.servicios.length} · trabajadores: ${snapshot.trabajadores.length}`
        : ""),
  );

  await db.end();

  if (fallos.length > 0) {
    process.exitCode = 1;
  }
})();
