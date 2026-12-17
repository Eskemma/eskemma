// Corte de adjuntos — cableado del cliente (sin pruebas de DOM): aviso con costo antes de subir, topes al elegir, bandera de autorización
// solo con archivos, etiqueta del botón y texto del servidor cuando rechaza.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("app/moddulo/components/ModduloChat.tsx", "utf8");

describe("ModduloChat — adjuntos", () => {
  it("valida número y tamaño AL ELEGIR (antes de poner el archivo en pendientes y de subirlo)", () => {
    expect(src).toMatch(/validarArchivosElegidos\(pendingFiles, files\)/);
    expect(src).toMatch(/setPendingFiles\(\(prev\) => \[\.\.\.prev, \.\.\.aceptados\]\)/);
    expect(src).not.toMatch(/setPendingFiles\(\(prev\) => \[\.\.\.prev, \.\.\.files\]\)/);
  });
  it("muestra el aviso con el costo MIENTRAS haya archivos pendientes, antes de la subida", () => {
    expect(src).toMatch(/pendingFiles\.length > 0 && \(\s*<p role="note"[^>]*>\s*\{textoAvisoAdjuntos\(/);
    // la subida ocurre solo dentro de sendMessage (al pulsar enviar); elegir el archivo solo lo deja pendiente
    expect(src.match(/uploadMedia\(/g)).toHaveLength(1);
    expect(src.indexOf("uploadMedia(")).toBeGreaterThan(src.indexOf("const sendMessage"));
  });
  it("la bandera `autorizarIA: true` solo se manda con archivos y solo aquí (un único origen)", () => {
    const apariciones = src.match(/autorizarIA/g) ?? [];
    expect(apariciones).toHaveLength(1);
    expect(src).toMatch(/autorizarIA: attachments\.length > 0 \? true : undefined/);
  });
  it("el botón de enviar con archivos se llama «Enviar y analizar archivos»", () => {
    expect(src).toMatch(/aria-label=\{pendingFiles\.length > 0 \? ETIQUETA_ENVIAR_CON_ARCHIVOS : "Enviar mensaje"\}/);
    expect(src).toContain("<span>{ETIQUETA_ENVIAR_CON_ARCHIVOS}</span>");
  });
  it("cuando el servidor rechaza muestra su texto y devuelve lo escrito (si el cuadro sigue vacío)", () => {
    expect(src).toMatch(/typeof cuerpo\.mensaje === "string"/);
    expect(src).toMatch(/setInput\(\(actual\) => \(actual === "" \? textoEnviado : actual\)\)/);
  });
  it("los rechazos al elegir se muestran como alerta y se limpian al quitar archivos o enviar", () => {
    expect(src).toMatch(/role="alert"[^>]*>\s*\{avisosArchivos\.map/);
    expect(src.match(/setAvisosArchivos\(\[\]\)/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
