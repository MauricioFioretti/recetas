// Lectura y escritura de recetas en Google Sheets.
// Columnas: A título | B ingredientes (lista JSON) | C autor | D preparación | E fecha

import { SHEET_NAME, SPREADSHEET_ID } from "./config.js";

const BASE = `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/`;
const LIMITE = 20_000;
const CODIGOS = { 401: "token_rechazado", 403: "sin_acceso", 404: "no_existe" };

export class ErrorPlanilla extends Error {
  constructor(codigo, detalle = "") {
    super(`${codigo} ${detalle}`.trim());
    this.name = "ErrorPlanilla";
    this.codigo = codigo;
  }
}

async function llamar(token, ruta, opciones) {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), LIMITE);
  let r, texto;
  try {
    r = await fetch(BASE + ruta, {
      ...opciones,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: corte.signal,
    });
    texto = await r.text();
  } catch {
    throw new ErrorPlanilla("sin_conexion");
  } finally {
    clearTimeout(reloj);
  }
  if (!r.ok) throw new ErrorPlanilla(CODIGOS[r.status] ?? "error_google", `${r.status} ${texto}`);
  return JSON.parse(texto);
}

// Devuelve las recetas de la más nueva a la más vieja
export async function leerRecetas(token) {
  const { values = [] } = await llamar(token, encodeURIComponent(`${SHEET_NAME}!A2:D`));
  return values
    .filter(([titulo]) => titulo?.trim())
    .map(([titulo, items, autor, preparacion]) => ({
      titulo: titulo.trim(),
      items: leerItems(items),
      autor: autor?.trim() || "Sin autor",
      preparacion: preparacion?.trim() || "",
    }))
    .reverse();
}

export async function agregarReceta(token, { titulo, items, autor, preparacion }) {
  const fila = [titulo, JSON.stringify(items), autor, preparacion, new Date().toISOString()];
  // RAW guarda el texto tal cual: con USER_ENTERED, un título como "1/2 kg de pan" podía
  // terminar convertido en fecha, y uno que empiece con "=" en fórmula
  await llamar(
    token,
    `${encodeURIComponent(`${SHEET_NAME}!A:E`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: "POST", body: JSON.stringify({ values: [fila] }) }
  );
}

function leerItems(celda = "") {
  try {
    const lista = JSON.parse(celda);
    if (Array.isArray(lista)) return lista.map(String).filter(Boolean);
  } catch {}
  return separarItems(celda); // por si alguien la escribió a mano en la planilla
}

// Uno por línea o, si está todo en una línea, separados por comas (sin cortar "1,5 kg")
export function separarItems(texto) {
  const limpio = texto.trim();
  const partes = limpio.includes("\n") ? limpio.split("\n") : limpio.match(/(?:\d,\d|[^,])+/g) ?? [];
  return partes.map((parte) => parte.trim()).filter(Boolean);
}
