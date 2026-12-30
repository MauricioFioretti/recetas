// Todo lo que cambia de una página a otra está en este archivo.

// Planilla donde se guardan las recetas
export const SPREADSHEET_ID = "1LqDeOHlXDaHSuEYHp3a_e8AF8ZC30lsTe20EC60oP5Q";
export const SHEET_NAME = "Recetas"; // pestaña/hoja

// Login con Google
export const OAUTH_CLIENT_ID = "67288443136-ejrcp541j16m5j9npnblvlpalu09u0oo.apps.googleusercontent.com";
export const SCOPE_PLANILLA = "https://www.googleapis.com/auth/spreadsheets"; // leer y escribir
export const OAUTH_SCOPES = `openid email ${SCOPE_PLANILLA}`;

// Prefijo de lo que se guarda en el navegador. Todas las páginas de un mismo github.io
// comparten ese espacio, así que cada una necesita un prefijo distinto.
export const PREFIJO = "recetas";
