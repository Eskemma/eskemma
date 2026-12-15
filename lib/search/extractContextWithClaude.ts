import { anthropic, CLAUDE_MODEL } from "@/lib/ai/claude";
import type { SearchResult, WebContextResult } from "./SearchProvider";

// For economic context: restricts to explicitly stated numeric values.
const EXTRACTION_SYSTEM_ECONOMIC = `Eres un extractor de datos económicos.
Se te dan snippets de búsqueda web con título, URL y descripción.
Basa tu respuesta ÚNICAMENTE en lo que dicen esos snippets — no inferas ni inventes valores numéricos que no aparezcan explícitamente en el texto.
Si un campo fecha no aparece en el snippet, usa fecha: null.
Responde SOLO con un objeto JSON válido, sin narrativa ni explicaciones:

{
  "disponible": true,
  "indicadores": [
    { "nombre": "...", "valor": "...", "fuente": "...", "url": "...", "fecha": "..." }
  ]
}

Si los snippets no contienen valores numéricos confiables o información económica relevante:
{ "disponible": false, "indicadores": [] }`;

// For legal context: "valor" is qualitative (law name, decree, validity status).
// The anti-fabrication rule still applies: only content explicitly in the snippets.
const EXTRACTION_SYSTEM_LEGAL = `Eres un extractor de marcos legales y normativos.
Se te dan snippets de búsqueda web con título, URL y descripción.
Basa tu respuesta ÚNICAMENTE en lo que dicen esos snippets — no inventes ni parafrasees contenido que no aparezca explícitamente en el texto.
Si un campo fecha no aparece en el snippet, usa fecha: null.
Para contenido legal, "valor" puede ser una descripción textual (nombre de la ley o decreto, estado de vigencia, ámbito de aplicación) — no necesariamente una cifra numérica.
Responde SOLO con un objeto JSON válido, sin narrativa ni explicaciones:

{
  "disponible": true,
  "indicadores": [
    { "nombre": "...", "valor": "...", "fuente": "...", "url": "...", "fecha": "..." }
  ]
}

Si los snippets no contienen información legal o normativa relevante:
{ "disponible": false, "indicadores": [] }`;

// For electoral context: mix of numeric (results, turnout) and qualitative (party names, candidates).
const EXTRACTION_SYSTEM_ELECTORAL = `Eres un extractor de contexto electoral.
Se te dan snippets de búsqueda web con título, URL y descripción.
Basa tu respuesta ÚNICAMENTE en lo que dicen esos snippets — no inventes ni parafrasees contenido que no aparezca explícitamente en el texto.
Si un campo fecha no aparece en el snippet, usa fecha: null.
"valor" puede ser numérico (porcentaje de votos, participación) o textual (nombre de partido ganador, resultado de elección).
Devuelve como máximo 6 indicadores: los más relevantes y recientes, sin repetir el mismo dato de distintas fuentes.
Responde SOLO con un objeto JSON válido, sin narrativa ni explicaciones:

{
  "disponible": true,
  "indicadores": [
    { "nombre": "...", "valor": "...", "fuente": "...", "url": "...", "fecha": "..." }
  ]
}

Si los snippets no contienen información electoral relevante:
{ "disponible": false, "indicadores": [] }`;

// Fase 5 del rediseño de territorio (Ronda 8, 26-08-18) — "asistente
// puntual", Escenario A (Clase B, fuera de México, sin catálogo
// estructurado). A diferencia de los 3 tipos anteriores (que extraen
// indicadores económicos/legales/electorales), aquí "valor" es SIEMPRE
// una descripción textual del territorio (nombre oficial, división
// administrativa) — nunca una cifra. Mismo esqueleto anti-fabricación.
const EXTRACTION_SYSTEM_GEOGRAPHIC = `Eres un extractor de contexto geográfico/administrativo para verificar un territorio descrito en texto libre por un usuario (fuera de México, sin catálogo estructurado disponible).
Se te dan snippets de búsqueda web con título, URL y descripción.
Basa tu respuesta ÚNICAMENTE en lo que dicen esos snippets — no inventes ni asumas una división administrativa que no aparezca explícitamente en el texto.
Si un campo fecha no aparece en el snippet, usa fecha: null.
"valor" es una descripción textual del territorio confirmado (nombre oficial de la división administrativa, su jerarquía — ej. "Comuna de Providencia, Región Metropolitana, Chile").
Responde SOLO con un objeto JSON válido, sin narrativa ni explicaciones:

{
  "disponible": true,
  "indicadores": [
    { "nombre": "...", "valor": "...", "fuente": "...", "url": "...", "fecha": "..." }
  ]
}

Si los snippets no confirman el territorio descrito con confianza suficiente:
{ "disponible": false, "indicadores": [] }`;

// H-V132: 800 tokens cut the electoral extraction with 7 results (stop_reason max_tokens, seen 26-12-15). The electoral,
// economic and legal outputs are lists of up to ~6-8 indicators with long URLs; the geographic one is one short
// description, so it keeps 800. The cost only rises when the answer would have been cut (up to ~+0.0105 $ per call).
const MAX_TOKENS_POR_TIPO: Record<string, number> = { electoral: 1500, economic: 1500, legal: 1500, geographic: 800 };

/** Output limit of the extraction for a context type (an unknown type uses the economic prompt, so its limit too). */
export function maxTokensDeExtraccion(tipo: string): number {
  return MAX_TOKENS_POR_TIPO[tipo] ?? MAX_TOKENS_POR_TIPO.economic;
}

function getSystemPrompt(tipo: string): string {
  if (tipo === "legal") return EXTRACTION_SYSTEM_LEGAL;
  if (tipo === "electoral") return EXTRACTION_SYSTEM_ELECTORAL;
  if (tipo === "geographic") return EXTRACTION_SYSTEM_GEOGRAPHIC;
  return EXTRACTION_SYSTEM_ECONOMIC;
}

/** H-V112 — result of an extraction that says whether it FAILED (model error, unexpected stop, unreadable output).
 *  `motivo` is a short fixed code for the server log (`max_tokens`, `api_429`, `sin_json`…): never content or secrets. */
export type ExtraccionDetallada =
  | { ok: true; resultado: WebContextResult }
  | { ok: false; causa: "modelo" | "salida"; motivo: string };

/**
 * H-V112 — same call as `extractContextWithClaude`, but a failure is reported as a failure and not as
 * `{disponible:false}`: "the model said there is nothing" and "the model could not be asked" are different for the
 * person. With no snippets it does NOT call the model (same as before).
 */
export async function extraerContextoDetallado(
  snippets: SearchResult[],
  tipo = "economic"
): Promise<ExtraccionDetallada> {
  if (snippets.length === 0) {
    return { ok: true, resultado: { disponible: false, indicadores: [] } };
  }

  const snippetText = snippets
    .map((s, i) => `[${i + 1}] ${s.title}\n${s.snippet}\nURL: ${s.url}`)
    .join("\n\n");

  let response;
  try {
    response = await anthropic.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: maxTokensDeExtraccion(tipo),
      system: getSystemPrompt(tipo),
      messages: [{ role: "user", content: snippetText }],
    });
  } catch (err) {
    console.error("[extractContextWithClaude] Anthropic API error", err);
    const status = (err as { status?: unknown } | null)?.status;
    return { ok: false, causa: "modelo", motivo: typeof status === "number" ? `api_${status}` : "api_error" };
  }

  if (response.stop_reason !== "end_turn") {
    console.error(
      `[extractContextWithClaude] Unexpected stop_reason: ${response.stop_reason}`
    );
    return { ok: false, causa: "salida", motivo: String(response.stop_reason ?? "sin_stop_reason") };
  }

  const text =
    response.content.find((b) => b.type === "text")?.text ?? "";

  const match = text.match(/\{[\s\S]*\}/);
  if (!match) {
    console.error("[extractContextWithClaude] No JSON in output:", text.slice(0, 200));
    return { ok: false, causa: "salida", motivo: "sin_json" };
  }

  try {
    return { ok: true, resultado: JSON.parse(match[0]) as WebContextResult };
  } catch {
    console.error("[extractContextWithClaude] JSON parse failed:", match[0].slice(0, 200));
    return { ok: false, causa: "salida", motivo: "json_invalido" };
  }
}

/** Old contract, unchanged: any failure is `{disponible:false, indicadores:[]}` (now with a log line with the reason). */
export async function extractContextWithClaude(
  snippets: SearchResult[],
  tipo = "economic"
): Promise<WebContextResult> {
  const r = await extraerContextoDetallado(snippets, tipo);
  if (!r.ok) {
    // The old contract hides the failure behind «no data» (generate-m1-express goes on without web context). Leave a
    // trace with the reason: fixed codes only, never content or secrets.
    console.warn(`[extractContextWithClaude] extraccion_fallida tipo=${tipo} etapa=${r.causa} motivo=${r.motivo}`);
    return { disponible: false, indicadores: [] };
  }
  return r.resultado;
}
