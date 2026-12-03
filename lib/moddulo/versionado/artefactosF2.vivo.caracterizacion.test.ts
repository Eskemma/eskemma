// 2c-2c — CARACTERIZACIÓN sobre 12bcc6f: hashes LITERALES de la proyección viva (`vivoF2M1`) y de la huella de aprobación
// (`huellaMapaPESTEL`), antes de que existiera `m1.recuperadoDe` o `generadoEn`. Esta prueba NO se edita.
import { describe, expect, it } from "vitest";
import { huellaMapaPESTEL } from "@/lib/moddulo/m1Huella";
import { huellaContenido } from "@/lib/versionado/huella";
import { vivoF2M1 } from "./artefactosF2";

const dim = (code: string) => ({
  code, label: code, clasificacion: "NEUTRAL", confidence: 70, narrativa: `original ${code}`,
  senalesFavorables: [], senalesAdversas: [], senalesInciertas: [],
});
const mapa = { P: dim("P"), E: dim("E"), S: dim("S"), T: dim("T"), Ec: dim("Ec"), L: dim("L") };
const en = "2026-11-01T10:00:00.000Z";
const aprobacion = { por: "u1", en, huella: "h", categoriasEditadas: 0, total: 6 };

export const CASOS = {
  express: { linkedSource: { kind: "express", componente: "moddulo", sourceId: "p1", payload: mapa }, m1: { creadoEn: en } },
  expressAprobado: { linkedSource: { kind: "express", componente: "moddulo", sourceId: "p1", payload: mapa }, m1: { creadoEn: en, aprobacion } },
  pestel: { linkedSource: { kind: "T22", componente: "centinela", sourceId: "x", sourceAnalysisId: "a", payload: mapa }, m1: { creadoEn: en, ediciones: {} } },
  reabierto: { linkedSource: { kind: "express", componente: "moddulo", sourceId: "p1", payload: mapa }, m1: { creadoEn: en, reabiertoEn: en } },
};

describe("hashes literales de 12bcc6f", () => {
  it("proyección viva", () => {
    expect(Object.fromEntries(Object.entries(CASOS).map(([k, v]) => [k, huellaContenido(vivoF2M1(v as never))]))).toMatchInlineSnapshot(`
      {
        "express": "e9e9038613d54a36bc28cd0df41dac24850a830820e4c71ede9507ce729cef80",
        "expressAprobado": "ffccde404eff863294c80b9418914c439590af9c945a28b91c2e24b01d0efb74",
        "pestel": "b344bddb7ae819a1ac813afb755afb5ab4fd37c32ad73ca90ad5d2f3e590d9a1",
        "reabierto": "95b06337cbf59eab8fca9c3f3afac2f3ac99af369c8df30461126b0af46e13b2",
      }
    `);
  });
  it("huella de aprobación", () => {
    expect(huellaMapaPESTEL(mapa as never)).toMatchInlineSnapshot(`"e99371df61e121ae5590d709ed1804423582f3027c17694a05c6655ded14089a"`);
  });
});
