// The open questions shown on screen as engineer notes (odd/tasks/round-density-notes-dashboard.md, S15, S20, S21). Each
// key is the note's question key in the API (GET/POST /engineer-notes) and is named next to its Q number in
// docs/engineer-questions.md, so the answers stored in the app can be read back against the question.

/** A question key as the API accepts it. */
export const noteKeyPattern = /^[a-z0-9-]{1,64}$/;

export const engineerQuestions = {
  'contractor-labors': {
    id: 'Q23',
    text: '¿Los contratistas ofrecen una o más labores? Lo necesitamos para definir la relación entre contratistas y labores.',
  },
  // Shown in Recetas and in Líneas de receta: both screens share the answers.
  'recipes-fixed': {
    id: 'Q24',
    text: '¿Una receta es fija o cambia con el tiempo? ¿Necesitan esta herramienta o puede prescindirse?',
  },
  'client-producers': {
    id: 'Q25',
    text: '¿Los productores de un cliente son eventuales o conviene darlos de alta en el sistema con su propio catálogo?',
  },
  // round-polish S7 d: shown at the top of the plot sheet in Cuaderno de campo.
  'notebook-filters': {
    id: 'Q26',
    text: '¿Hace falta filtrar el cuaderno por fecha y por campaña? ¿Está bien que el historial se ordene por fecha descendente (lo más reciente primero)?',
  },
};

export const questionText = key => engineerQuestions[key]?.text ?? '';
