import { borrar, guardar, leerJSON } from "./almacen.js";
import { PREFIJO } from "./config.js";
import {
  cuentaGuardada, descartarToken, ErrorOAuth, pedirToken, prepararGoogle, renovarToken, tokenVigente,
} from "./oauth.js";
import { agregarReceta, leerRecetas, separarItems } from "./planilla.js";

const CLAVE_RECETAS = `${PREFIJO}_cache_v1`;     // últimas recetas leídas
const CLAVE_BORRADOR = `${PREFIJO}_borrador_v1`; // receta a medio escribir
const CAMPOS = ["titulo", "autor", "items", "preparacion"];

const $ = (id) => document.getElementById(id);
const btnActualizar = $("btn-actualizar");
const buscador = $("buscador");
const mural = $("mural");
const panelAgregar = $("agregar");
const form = $("form-receta");
const btnGuardar = form.querySelector("button");

let recetas = leerJSON(CLAVE_RECETAS) ?? [];
let ultimaLectura = 0; // 0 = en esta visita todavía no se leyó la planilla
let turno = 0;         // si hay varias lecturas a la vez, vale solo la última

// ================== ESTADO Y MENSAJES ==================
function mostrarEstado(tipo, texto) {
  $("estado").className = `sync-pill ${tipo}`;
  $("estado-texto").textContent = texto;
}

function mostrarAviso(texto = "", tipo = "", aviso = $("aviso")) {
  aviso.textContent = texto;
  aviso.className = `aviso ${tipo}`;
  aviso.hidden = !texto;
}

function mostrarCuenta() {
  $("cuenta-email").textContent = cuentaGuardada();
  $("cuenta").hidden = !cuentaGuardada();
}

function explicar(error, guardando = false) {
  const cuenta = cuentaGuardada() || "Esta cuenta";
  switch (error.codigo) {
    case "popup_failed_to_open":
      return "El navegador bloqueó la ventana de Google. Permití las ventanas emergentes de esta página y probá de nuevo.";
    case "popup_closed":
    case "access_denied":
      return "No se completó la conexión con Google. Podés probar de nuevo cuando quieras.";
    case "falta_permiso":
      return "Google reconoció tu cuenta, pero falta el permiso para la planilla. Tocá «Conectar» otra vez y aceptalo; si aparece una casilla, marcala.";
    case "google_no_disponible":
      return "No se pudo cargar el login de Google. Revisá la conexión, o si lo está frenando un bloqueador de anuncios.";
    case "sin_respuesta":
      return "Google no respondió. Probá de nuevo.";
    case "sin_conexion":
      return guardando
        ? "Google no respondió. Antes de guardar otra vez, actualizá y fijate si la receta ya aparece. Lo que escribiste no se pierde."
        : "No hay conexión con Google. Probá de nuevo en un rato.";
    case "sin_acceso":
      return guardando
        ? `${cuenta} no tiene permiso para agregar recetas.`
        : `${cuenta} no tiene acceso a las recetas. Cambiá de cuenta o pedile acceso a quien administra la planilla.`;
    default:
      console.error(error);
      return "Google devolvió un error. Probá de nuevo en un rato.";
  }
}

function mostrarFalla(error, huboClic) {
  const { codigo } = error;
  if (codigo === "sin_acceso") {
    // quien ya no tiene acceso tampoco debería seguir viendo la copia guardada
    recetas = [];
    borrar(CLAVE_RECETAS);
    dibujar();
  }

  const hayCopia = recetas.length > 0;
  const sinRed = codigo === "sin_conexion" || navigator.onLine === false;
  const alcanzaConActualizar = sinRed
    || ["popup_failed_to_open", "google_no_disponible", "sin_respuesta", "error_google"].includes(codigo);

  btnActualizar.textContent = hayCopia && alcanzaConActualizar ? "Actualizar" : "Conectar";
  mostrarEstado("offline", sinRed ? "Sin conexión" : hayCopia ? "Sin actualizar" : "Falta conectar");

  if (huboClic || codigo === "sin_acceso") mostrarAviso(explicar(error), "error");
  else if (hayCopia && codigo === "popup_failed_to_open") {
    mostrarAviso("Son las recetas de tu última visita. Si permitís las ventanas emergentes de esta página, se actualizan solas.");
  } else mostrarAviso(hayCopia ? "Son las recetas de tu última visita." : "");
}

// ================== RECETAS EN PANTALLA ==================
const sinAcentos = (texto) => texto.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

function crearTarjeta(receta) {
  const tarjeta = $("plantilla-receta").content.firstElementChild.cloneNode(true);
  const buscar = (selector) => tarjeta.querySelector(selector);
  const llenar = (lista, textos) => lista.append(...textos.map((texto) => {
    const li = document.createElement("li");
    li.textContent = texto;
    return li;
  }));

  buscar("h2").textContent = receta.titulo;
  buscar(".autor-receta").textContent = `Autor: ${receta.autor}`;
  llenar(buscar("ul"), receta.items);

  const pasos = receta.preparacion.split("\n").map((paso) => paso.trim()).filter(Boolean);
  if (pasos.length) llenar(buscar(".prep-lista"), pasos);
  else tarjeta.querySelectorAll(".prep-titulo, .prep-lista").forEach((nodo) => nodo.remove());

  buscar(".btn-copiar-receta").addEventListener("click", (e) => copiar(receta, e.currentTarget));

  tarjeta.clave = `${receta.titulo}|${receta.autor}`;
  tarjeta.textoBuscable = sinAcentos([receta.titulo, receta.autor, ...receta.items].join(" "));
  return tarjeta;
}

function dibujar() {
  const abiertas = new Set([...mural.children].filter((t) => t.open).map((t) => t.clave));
  mural.replaceChildren(...recetas.map(crearTarjeta));
  for (const tarjeta of mural.children) tarjeta.open = abiertas.has(tarjeta.clave);
  filtrar();
}

function filtrar() {
  const palabras = sinAcentos(buscador.value).split(/\s+/).filter(Boolean);
  const visibles = [...mural.children].filter((tarjeta) => {
    tarjeta.hidden = !palabras.every((palabra) => tarjeta.textoBuscable.includes(palabra));
    return !tarjeta.hidden;
  });
  if (palabras.length && visibles.length === 1) visibles[0].open = true;

  const total = recetas.length;
  buscador.parentElement.hidden = !total;
  $("cantidad").textContent =
    palabras.length ? `${visibles.length} de ${total} recetas`
    : total ? `${total} ${total === 1 ? "receta" : "recetas"}`
    : ultimaLectura ? "Todavía no hay recetas."
    : "Conectate con Google para ver las recetas.";
}

async function copiar(receta, boton) {
  const partes = [receta.titulo, receta.items.join("\n")];
  if (receta.preparacion) partes.push(`Preparación:\n${receta.preparacion}`);
  try {
    await navigator.clipboard.writeText(partes.join("\n\n"));
    boton.textContent = "¡Copiado!";
  } catch {
    boton.textContent = "No se pudo copiar";
  }
  setTimeout(() => { boton.textContent = "Copiar receta"; }, 1500);
}

// ================== LEER LA PLANILLA ==================
// pedirNuevo dice cómo conseguir un token si no hay: renovarToken (sin mostrar pantallas),
// pedirToken (solo desde un clic) o nada (se rinde sin molestar).
async function conToken(accion, pedirNuevo) {
  const conseguir = async () => {
    if (!pedirNuevo) throw new ErrorOAuth("sin_token");
    return pedirNuevo();
  };

  const token = tokenVigente() || await conseguir();
  try {
    return await accion(token);
  } catch (error) {
    if (error.codigo !== "token_rechazado") throw error;
    descartarToken(); // venció antes de tiempo o le quitaron el permiso
    return accion(await conseguir());
  }
}

async function actualizar(pedirNuevo, huboClic = false) {
  const miTurno = ++turno;
  mostrarEstado("saving", "Actualizando…");
  mostrarAviso();

  let nuevas, falla;
  try {
    nuevas = await conToken(leerRecetas, pedirNuevo);
  } catch (error) {
    falla = error;
  }
  if (miTurno !== turno) return;

  mostrarCuenta();
  if (falla) return mostrarFalla(falla, huboClic);

  ultimaLectura = Date.now();
  mostrarEstado("ok", "Al día");
  btnActualizar.textContent = "Actualizar";
  if (JSON.stringify(nuevas) === JSON.stringify(recetas)) return filtrar();
  recetas = nuevas;
  guardar(CLAVE_RECETAS, recetas);
  dibujar();
}

btnActualizar.addEventListener("click", () => actualizar(pedirToken, true));

$("btn-cuenta").addEventListener("click", async () => {
  try {
    await pedirToken({ elegirCuenta: true });
  } catch (error) {
    return mostrarAviso(explicar(error), "error"); // sigue con la cuenta anterior
  }
  actualizar(undefined, true);
});

// Al volver a la página o recuperar internet, busca recetas nuevas sin abrir ventanas
function refrescarSiConviene() {
  const pasoUnMinuto = Date.now() - ultimaLectura > 60_000;
  if (document.visibilityState === "visible" && pasoUnMinuto && tokenVigente()) actualizar();
}
document.addEventListener("visibilitychange", refrescarSiConviene);
window.addEventListener("online", refrescarSiConviene);

buscador.addEventListener("input", filtrar);

// ================== AGREGAR UNA RECETA ==================
const leerFormulario = () => Object.fromEntries(CAMPOS.map((campo) => [campo, form.elements[campo].value]));

form.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (btnGuardar.disabled) return;

  const { titulo, autor, items, preparacion } = leerFormulario();
  const receta = {
    titulo: titulo.trim(),
    autor: autor.trim() || "Anónimo",
    items: separarItems(items),
    preparacion: preparacion.trim(),
  };
  if (!receta.titulo || !receta.items.length) {
    return mostrarAviso("Completá el título y al menos un ingrediente.", "error", $("aviso-form"));
  }

  btnGuardar.disabled = true;
  btnGuardar.textContent = "Guardando…";
  mostrarAviso("", "", $("aviso-form"));
  try {
    await conToken((token) => agregarReceta(token, receta), pedirToken);
  } catch (error) {
    return mostrarAviso(explicar(error, true), "error", $("aviso-form")); // lo escrito queda en el formulario
  } finally {
    btnGuardar.disabled = false;
    btnGuardar.textContent = "Agregar receta";
  }

  form.reset();
  borrar(CLAVE_BORRADOR);
  panelAgregar.open = false;
  buscador.value = "";
  window.scrollTo(0, 0); // arriba están el aviso y la receta nueva
  await actualizar();
  mostrarAviso(`Se guardó «${receta.titulo}».`, "ok");
});

// Enter en título o autor pasa a los ingredientes en vez de enviar el formulario
for (const campo of ["titulo", "autor"]) {
  form.elements[campo].addEventListener("keydown", (evento) => {
    if (evento.key !== "Enter") return;
    evento.preventDefault();
    form.elements.items.focus();
  });
}

// Lo que se va escribiendo sobrevive si se cierra o recarga la página
form.addEventListener("input", () => guardar(CLAVE_BORRADOR, leerFormulario()));

function restaurarBorrador() {
  const borrador = leerJSON(CLAVE_BORRADOR);
  if (!borrador || !CAMPOS.some((campo) => borrador[campo]?.trim())) return;
  for (const campo of CAMPOS) form.elements[campo].value = borrador[campo] ?? "";
  panelAgregar.open = true;
}

// ================== INICIO ==================
dibujar(); // muestra enseguida la copia de la última visita
restaurarBorrador();
mostrarCuenta();
prepararGoogle().catch(() => {}); // si falla, se avisa recién cuando haga falta

if (cuentaGuardada() || tokenVigente()) actualizar(renovarToken);
else mostrarEstado("offline", "Falta conectar");
