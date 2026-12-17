---
screen: analisis-de-suelo
title: Análisis de suelo
summary: Análisis de suelo de todos los lotes, con filtros por cliente, campo, lote y campaña, sus resultados y el historial de cada parámetro.
video:
reviewed: 2026-12-17
related: [lotes, clientes, proveedores, campanas]
---

# Análisis de suelo

## Para qué sirve

Registra los análisis de suelo de un lote: cuándo se muestreó, qué laboratorio lo analizó, cómo se tomaron las muestras
y los valores de cada parámetro. Todos los análisis del lote quedan a la vista, de todas las campañas, y un historial
por parámetro muestra cómo evolucionó cada valor.

Se cargan y se consultan en dos lugares:

- La sección **Catálogos → Análisis de suelo** lista los análisis de todos los lotes, del muestreo más reciente al más
  antiguo, con su cliente, campo, lote, campaña, fecha de muestreo, laboratorio, método y cantidad de resultados. Los
  filtros por cliente, campo, lote y campaña y la búsqueda acotan la lista; el formulario de la derecha carga uno nuevo
  o corrige el elegido.
- El panel de la ficha del lote (**Clientes → cliente → campo → lote**) muestra solo los análisis de ese lote y el
  historial por parámetro.

## Conceptos

**Análisis de suelo**

| Campo | Significado y reglas |
| --- | --- |
| Lote | Obligatorio. En la sección se elige al crear el análisis (código · lote, con su campo y cliente); en la ficha del lote es ese lote. No cambia después. |
| Campaña | Obligatoria. |
| Fecha de muestreo | Obligatoria. |
| Fecha de análisis | Opcional. |
| Laboratorio | Opcional. Solo proveedores de tipo "Laboratorio de suelos". |
| Método de muestreo | **Promedio del lote** (un valor por parámetro para todo el lote) o **Estaciones de muestreo** (cada resultado indica su estación). |
| Detalle del muestreo | Opcional. Cantidad de muestras, ubicación, criterio. |
| Enlace al shape o KML | Opcional. Dirección del archivo con la zona de muestreo, sin espacios, hasta 300 caracteres. |
| Observaciones | Opcional. |

**Resultado**: una línea por parámetro medido. Al menos uno por análisis.

| Campo | Significado y reglas |
| --- | --- |
| Parámetro | Obligatorio, hasta 100 caracteres. Texto libre con sugerencias (pH, Materia orgánica, Fósforo extractable (P Bray), Nitratos (N-NO3), Azufre (S-SO4), Zinc, etc.). |
| Valor | Obligatorio. Número, hasta 4 decimales. |
| Unidad | Opcional, hasta 30 caracteres. Sugerencias: %, ppm, mg/kg, dS/m, cmol/kg. El pH no lleva unidad. |
| Profundidad | Opcional, hasta 30 caracteres, por ejemplo `0-20 cm`. |
| Estación | Obligatoria con muestreo por estaciones, hasta 60 caracteres. |

**Historial por parámetro**: agrupa los resultados de todos los análisis del lote por parámetro (sin distinguir
mayúsculas ni acentos) y los ordena del más antiguo al más reciente.

## Cómo se hace

**Encontrar un análisis**

1. Abre **Catálogos → Análisis de suelo**.
2. Elige cliente, campo, lote o campaña en los filtros. Al elegir un cliente, los campos y lotes ofrecidos son los
   suyos; al elegir un lote, su campo y su cliente quedan elegidos. **Todos** quita un filtro.
3. Escribe en **Buscar** parte del nombre del cliente, del campo, del lote, de la campaña o del laboratorio.

**Cargar un análisis**

1. En **Catálogos → Análisis de suelo**, completa el formulario de la derecha y elige el **Lote** por código, nombre,
   campo o cliente. Desde la ficha de un lote, pulsa **Nuevo análisis** en su panel: el lote ya está elegido.
2. Elige campaña, fechas, laboratorio y método de muestreo; describe el muestreo y pega el enlace al shape o KML si
   lo tienes.
3. En **Resultados**, completa parámetro, valor, unidad y profundidad. Con estaciones, completa también la estación.
4. Pulsa **Agregar resultado** para otra línea; el cursor pasa al parámetro nuevo. **Quitar** borra una línea.
5. Pulsa **Crear análisis**.

**Corregir un análisis**

1. Pulsa **Editar** en la fila del análisis, en la sección o en el panel del lote. En la sección, el lote se muestra
   arriba del formulario y no se puede cambiar.
2. Cambia lo necesario y pulsa **Guardar cambios**. Los resultados se reemplazan por los del formulario.
3. **Descartar** (o Escape) vuelve al formulario de un análisis nuevo sin guardar; si cambiaste algo, pregunta antes.

**Ver la zona de muestreo**

1. En el panel del lote, pulsa **Ver zona de muestreo** en la fila del análisis (aparece cuando hay enlace).

**Eliminar un análisis de suelo**

1. Pulsa **Editar** en el análisis (en esta pantalla o en el panel del lote).
2. Al pie del formulario, en **Más acciones**, pulsa **Eliminar** y confirma ("¿Eliminar ...? Esta acción no se puede
   deshacer."). **Cancelar** o Escape cierran la confirmación sin cambiar nada. El listado se actualiza y aparece
   "Se eliminó ...".

## Reglas y validaciones

| Situación | Mensaje |
| --- | --- |
| Ningún resultado | Carga al menos un resultado del análisis. |
| Muestreo por estaciones con un resultado sin estación | Cada resultado necesita su estación cuando el muestreo es por estaciones. |
| Enlace con espacios | El enlace al shape o KML no puede tener espacios. |
| Método de muestreo inválido | Elige un método de muestreo válido. |
| Laboratorio de otro tipo | Elige un laboratorio de suelos. |
| Fecha de muestreo vacía | Indica la fecha de muestreo. |
| Parámetro vacío en un resultado | Indica el parámetro. |
| Parámetro, unidad, profundidad o estación demasiado largos | El parámetro no puede superar los 100 caracteres. (La unidad y la profundidad, 30; la estación, 60.) |
| Enlace de más de 300 caracteres | El enlace al shape o KML no puede superar los 300 caracteres. |
| Lote sin elegir (sección) | Elige un lote. |
| Faltan campañas | Primero crea campañas en su catálogo. |
| Faltan lotes (sección) | Primero crea lotes en Clientes. |

- Las líneas de resultado totalmente vacías se ignoran al guardar.
- Un análisis nunca cambia de lote.

- **Eliminar** no se puede deshacer; pide confirmar antes.
- Al cargar un análisis nuevo solo se ofrecen lotes, campañas y laboratorios activos; al editar, los que ya tenía se ven
  con "(de baja)".

## Preguntas abiertas

- Q17: qué parámetros, unidades y profundidades usan los ingenieros. Hoy el parámetro es texto libre con una lista
  sugerida ([preguntas](../engineer-questions.md)).

## Notas técnicas

- Rutas: `GET /soil-analyses` (sin `plotId`, todos los lotes; con `?plotId=`, todas las campañas de un lote; muestreo
  más reciente primero), `GET /soil-analyses/{id}`,
  `POST /soil-analyses`, `PUT /soil-analyses/{id}` (reemplazo completo con resultados; un `plotId` enviado se ignora).
- Tablas: `soil_analyses`, `soil_analysis_results`. Migración `012_analyses.sql`.
- La sección carga clientes, campos, lotes, campañas y laboratorios de suelos para mostrar los nombres; los filtros y
  la búsqueda se aplican en el navegador.
- Código: `web/app/backoffice/soil-analyses.jsx` (sección `SoilAnalysesSection` y panel del lote), `analyses.mjs`;
  dominio `SoilAnalysisService.cs`.
- Borrado (round-polish S8): `DELETE /<ruta>/{id}?revision=n` para `soil-analyses`. Pantalla: `record-actions.jsx` y `lifecycle.mjs`.
