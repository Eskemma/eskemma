// 1a-1c-2 — POST solicitar-subida con el FRENO por persona (H-V170): si el nombre termina en .pdf y la persona ya tuvo 3 PDF rechazados por nuestro vigilante en las últimas 24 h,
// 429 `pdf_pausado` con Retry-After ANTES de crear la subida (así no sube hasta 50 MB en vano). Solo PDF, solo esa persona.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pendientes } = vi.hoisted(() => ({ pendientes: [] as Array<() => Promise<void> | void> }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (fn: () => Promise<void> | void) => void pendientes.push(fn) }));
vi.mock("@/lib/server/auth-helpers", () => ({ getSessionFromRequest: vi.fn() }));
vi.mock("@/lib/firebase-admin", async () => {
  const { createMockAdminDb } = await import("@/lib/moddulo/__tests__/fixtures/adminMocks");
  return { adminDb: createMockAdminDb(), adminStorage: { bucket: () => ({ file: () => ({ delete: async () => undefined }) }) } };
});

import { getSessionFromRequest } from "@/lib/server/auth-helpers";
import { adminDb } from "@/lib/firebase-admin";
import { mockSessionPayload, type createMockAdminDb } from "@/lib/moddulo/__tests__/fixtures/adminMocks";
import { COLECCION_FRENO } from "@/lib/moddulo/documentos/freno";
import { COLECCION_SUBIDAS } from "@/lib/moddulo/documentos/subidas";
import { textoRechazo } from "@/lib/moddulo/documentos/textos";
import { POST } from "./route";

const db = adminDb as unknown as ReturnType<typeof createMockAdminDb>;
const H = 60 * 60_000;
const AHORA = new Date("2026-12-25T12:00:00.000Z").getTime();
const COL = `moddulo_projects/p1/${COLECCION_SUBIDAS}`;
const COLABORADORES = [{ uid: "owner", role: "owner" }, { uid: "coco", role: "co-consultant" }];
const TRES = [AHORA - 3 * H, AHORA - 2 * H, AHORA - H];
const sembrar = (freno: Record<string, unknown> = {}) => {
  db.reset({ "moddulo_projects/p1": { name: "P", collaborators: COLABORADORES }, ...freno });
  db.rechazarUndefined(true);
  pendientes.length = 0;
};
const sesion = (uid: string) => vi.mocked(getSessionFromRequest).mockResolvedValue(mockSessionPayload({ uid }));
const pedir = (cuerpo: unknown) =>
  POST(new Request("http://local/api/moddulo/projects/p1/documentos/solicitar-subida", { method: "POST", body: JSON.stringify(cuerpo) }) as never, { params: Promise.resolve({ projectId: "p1" }) });
const creadas = () => Object.keys(db.snapshot()).filter((k) => k.startsWith(`${COL}/`));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  sesion("owner");
});

describe("PDF con el freno de la persona activo", () => {
  it("429 pdf_pausado con texto, Retry-After (hasta que el más viejo cumpla 24 h) y SIN crear la subida", async () => {
    sembrar({ [`${COLECCION_FRENO}/owner`]: { golpes: TRES } });
    const r = await pedir({ nombre: "Informe.pdf", bytes: 1234 });
    const b = await r.json();
    expect(r.status).toBe(429);
    expect(b).toMatchObject({ error: "pdf_pausado", texto: textoRechazo("pdf_pausado"), reintentarEnSegundos: 21 * 3600 });
    expect(r.headers.get("Retry-After")).toBe(String(21 * 3600));
    expect(creadas()).toEqual([]);
    expect(pendientes).toHaveLength(0); // no hay barrido: no pasó nada
  });
  it("cualquier mayúscula de la extensión cuenta, y el nombre se normaliza antes (espacios al final)", async () => {
    sembrar({ [`${COLECCION_FRENO}/owner`]: { golpes: TRES } });
    for (const nombre of ["INFORME.PDF", "informe.Pdf", "  informe.pdf  "]) expect((await pedir({ nombre, bytes: 10 })).status, nombre).toBe(429);
  });
  it("solo frena PDF: un Word, un Excel o un texto de la misma persona pasan", async () => {
    sembrar({ [`${COLECCION_FRENO}/owner`]: { golpes: TRES } });
    for (const nombre of ["Informe.docx", "datos.xlsx", "nota.txt", "pdf.txt", "informe.pdf.docx"]) {
      sembrar({ [`${COLECCION_FRENO}/owner`]: { golpes: TRES } });
      expect((await pedir({ nombre, bytes: 10 })).status, nombre).toBe(200);
    }
  });
  it("es POR PERSONA: los golpes del dueño no bloquean al co-consultor", async () => {
    sembrar({ [`${COLECCION_FRENO}/owner`]: { golpes: TRES } });
    sesion("coco");
    expect((await pedir({ nombre: "Informe.pdf", bytes: 10 })).status).toBe(200);
  });
  it("con 2 golpes, o con 3 de hace más de 24 h, NO bloquea", async () => {
    sembrar({ [`${COLECCION_FRENO}/owner`]: { golpes: TRES.slice(1) } });
    expect((await pedir({ nombre: "Informe.pdf", bytes: 10 })).status).toBe(200);
    sembrar({ [`${COLECCION_FRENO}/owner`]: { golpes: [AHORA - 30 * H, AHORA - 29 * H, AHORA - 25 * H] } });
    expect((await pedir({ nombre: "Informe.pdf", bytes: 10 })).status).toBe(200);
  });
  it("sin documento de freno nada cambia", async () => {
    sembrar();
    const r = await pedir({ nombre: "Informe.pdf", bytes: 10 });
    expect(r.status).toBe(200);
    expect(creadas()).toHaveLength(1);
  });
  it("el freno no se evalúa antes del rol: un no colaborador sigue recibiendo el 404 genérico (nada se filtra)", async () => {
    sembrar({ [`${COLECCION_FRENO}/ajeno`]: { golpes: TRES } });
    sesion("ajeno");
    const r = await pedir({ nombre: "Informe.pdf", bytes: 10 });
    expect([r.status, (await r.json()).error]).toEqual([404, "Proyecto no encontrado"]);
  });
  it("el registro no lleva nombres ni ids", async () => {
    sembrar({ [`${COLECCION_FRENO}/owner`]: { golpes: TRES } });
    const espia = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await pedir({ nombre: "secreto-sintetico.pdf", bytes: 10 });
    expect(JSON.stringify(espia.mock.calls)).not.toContain("secreto-sintetico");
    espia.mockRestore();
  });
});
