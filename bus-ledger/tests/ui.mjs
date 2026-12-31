// Estados de pantalla, anchos, tamaños táctiles, teclado y los dos flujos de cuenta
import { call, company, open, overflow, step, tx, visible, PW } from "./lib.mjs";

const org = await company("Rutas Prueba UI");
const acc = await org.user("Contable UI", "CONTABLE");
const driver = await org.user("Jose Garcia Rodriguez", "USER");
const b1 = await org.busito("Busito 1", driver.id);
await org.busito("Busito 2");
await call("POST", "/api/services/billing", { cookie: org.cookie, body: { action: "saveService", name: "Colegio San José", kind: "ESCUELA", payer: "CLIENTE", calc: "FIJO", frequency: "MENSUAL", amount: 1500, busitoId: b1 } });
for (const [type, amount, description, category, busitoId, date] of [
  ["INGRESO", 12500, "Mensualidad del colegio", "mensualidad", null, "2026-12-02"], ["GASTO", 85.5, "Diésel", "combustible", b1, "2026-12-29"],
  ["GASTO", 600, "Sueldo del chofer", "salario", b1, "2026-12-22"], ["GASTO", 9900.75, "Seguro anual de toda la flota", "seguro", null, "2026-11-12"],
]) await tx(org.cookie, { type, amount, description, category, busitoId, date });

const PAGES = [["busitos", `/busitos?id=${b1}`], ["reportes", "/reportes"], ["importar", "/importar"], ["admin", "/admin"], ["configuracion", "/configuracion"]];

for (const width of [360, 390, 768, 1280, 1440]) {
  const w = await open(org.cookie, width);
  await step("Anchos", `Administrador ${width}px`, "Datos con importes largos", "Recorrer los cinco módulos", "Sin desbordamiento horizontal", async () => {
    const bad = [];
    for (const [name, path] of PAGES) {
      await w.go(path);
      await w.page.getByRole("heading", { level: 1 }).waitFor();
      const over = await overflow(w.page);
      // Una tabla que necesite desplazamiento propio también cuenta como cifra cortada
      const clipped = await w.page.evaluate(() => [...document.querySelectorAll("main .overflow-x-auto")].filter((e) => e.scrollWidth > e.clientWidth + 1).length);
      if (over > 0 || clipped) bad.push(`${name}: ${over}px, tablas cortadas=${clipped}`);
      if (width === 390 || width === 1280) await w.shot(`pantalla-${name}-${width}`);
    }
    return [bad.length === 0, bad.join("; ") || "0 px", `${"tests/evidencia"}/pantalla-*-${width}.png`];
  });
  if (width === 390) {
    await step("Táctil", "Administrador 390px", "Cinco módulos", "Medir controles visibles", "Todos de 44 px o más", async () => {
      const small = [];
      for (const [name, path] of PAGES) {
        await w.go(path);
        await w.page.waitForTimeout(400);
        const found = await w.page.evaluate(() => [...document.querySelectorAll("button, a[href], select, input, summary")].flatMap((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || el.closest(".sr-only") || el.type === "file" || el.type === "checkbox") return [];
          return r.height < 43.5 || r.width < 43.5 ? [`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || el.name || "").trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`] : [];
        }));
        small.push(...found.map((f) => `${name}: ${f}`));
      }
      return [small.length === 0, small.join("; ") || "ninguno menor", "medición en navegador"];
    });
    await step("Navegación", "Administrador 390px", "Lista de busitos", "Elegir Busito 2 > Cambiar busito > atrás del navegador", "Vuelve a la lista con la selección marcada", async () => {
      await w.go("/busitos");
      await w.page.getByRole("button", { name: /Busito 2/ }).click();
      const detail = await visible(w.page.getByRole("heading", { level: 2, name: "Busito 2" }));
      await w.page.getByRole("button", { name: "Cambiar busito" }).click();
      const marked = await w.page.locator('button[aria-current="true"]').innerText();
      await w.page.goBack();
      const again = await visible(w.page.getByRole("heading", { level: 2, name: "Busito 2" }));
      return [detail && marked.includes("Busito 2") && again, `detalle=${detail}, marcado=${marked.split("\n")[0]}, atrás=${again}`, await w.shot("movil-busitos-retorno")];
    });
  }
  await w.close();
}

const w = await open(org.cookie);
await step("Busitos", "Administrador 1280px", "Busito 1 con gasto de combustible", "Pulsar la categoría Combustible", "Movimientos filtrado por busito, mes y categoría", async () => {
  await w.go(`/busitos?id=${b1}`);
  await w.page.getByRole("link", { name: /Combustible/ }).first().click();
  await w.page.getByText("Filtrando:").waitFor();
  await w.page.getByText(/Filtrando:.*Busito 1/).waitFor().catch(() => {});
  const line = await w.page.getByText("Filtrando:").innerText();
  const ok = (await visible(w.page.getByText("1 a 1 de 1 movimientos"))) && ["Gastos", "Combustible", "Busito 1"].every((t) => line.includes(t));
  return [ok, line, await w.shot("busitos-drill")];
});
await step("Busitos", "Administrador 1280px", "Dos busitos", "Nuevo busito > editar > marcar inactivo > dar de baja", "Aparece en Inactivos y tras la baja desaparece; el historial sigue", async () => {
  await w.go("/busitos");
  await w.page.getByRole("button", { name: "Nuevo busito" }).click();
  await w.dialog.getByLabel("Nombre").fill("Busito temporal");
  await w.dialog.getByRole("button", { name: "Guardar busito" }).click();
  await w.dialog.waitFor({ state: "hidden" });
  await w.page.getByRole("heading", { level: 2, name: "Busito temporal" }).waitFor();
  await w.page.getByRole("button", { name: "Editar busito" }).click();
  await w.dialog.getByLabel("Estado").selectOption("INACTIVO");
  await w.dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await w.dialog.waitFor({ state: "hidden" });
  await w.page.getByRole("button", { name: "Inactivos" }).click();
  const inactive = await visible(w.page.getByRole("button", { name: /Busito temporal/ }));
  const before = (await call("GET", "/api/transactions", { cookie: org.cookie })).d.length;
  await w.page.getByRole("button", { name: "Editar busito" }).click();
  await w.dialog.getByRole("button", { name: "Dar de baja este busito" }).click();
  await w.dialog.getByRole("button", { name: "Dar de baja", exact: true }).click();
  await w.dialog.waitFor({ state: "hidden" });
  await w.page.waitForTimeout(500);
  const gone = (await w.page.getByRole("button", { name: /Busito temporal/ }).count()) === 0;
  const after = (await call("GET", "/api/transactions", { cookie: org.cookie })).d.length;
  return [inactive && gone && before === after, `en inactivos=${inactive}, fuera tras baja=${gone}, movimientos ${before}→${after}`, "navegador"];
});
await step("Estados", "Administrador 1280px", "Busitos y usuarios cargados", "Buscar un texto que no existe", "Mensaje de búsqueda sin resultados", async () => {
  await w.go("/busitos");
  await w.page.getByRole("searchbox").fill("zzz");
  const bus = await visible(w.page.getByText("Ningún busito coincide"));
  await w.go("/admin");
  await w.page.getByRole("searchbox").fill("zzz");
  const users = await visible(w.page.getByText("Ningún usuario coincide"));
  return [bus && users, `busitos=${bus}, usuarios=${users}`, "navegador"];
});
for (const [name, path, api] of [["Busitos", "/busitos", "**/api/busitos"], ["Reportes", "/reportes", "**/api/transactions?**"], ["Importar", "/importar", "**/api/me"], ["Administración", "/admin", "**/api/admin/users"], ["Configuración", "/configuracion", "**/api/me"]]) {
  await step("Estados", "Administrador 1280px", `${name}: la primera lectura falla`, `Abrir ${name} > Reintentar`, "Error recuperable y luego contenido", async () => {
    const v = await open(org.cookie);
    let fail = true;
    // La cabecera también lee /api/me: se deja pasar y se corta la lectura de la página
    let calls = 0;
    await v.page.route(api, (route) => (fail && !(api.endsWith("/me") && ++calls === 1) ? route.fulfill({ status: 500, body: "" }) : route.continue()));
    await v.go(path);
    const shown = await visible(v.page.getByRole("button", { name: "Reintentar" }));
    const file = await v.shot(`error-${path.slice(1)}`);
    fail = false;
    if (shown) await v.page.getByRole("button", { name: "Reintentar" }).click();
    await v.page.waitForTimeout(800);
    const left = await v.page.getByRole("button", { name: "Reintentar" }).count();
    await v.close();
    return [shown && left === 0, `error=${shown}, tras reintentar=${left ? "sigue" : "cargó"}`, file];
  });
}
await step("Estados", "Administrador 1280px", "Lectura lenta", "Abrir Busitos", "Indicador de carga", async () => {
  await w.page.route("**/api/busitos", async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue().catch(() => {}); });
  await w.page.goto("http://localhost:3112/busitos");
  const shown = await visible(w.page.getByRole("status").getByText("Cargando busitos"));
  await w.page.unroute("**/api/busitos");
  return [shown, `indicador=${shown}`, "navegador"];
});
await step("Estados", "Administrador 1280px", "Empresa sin datos", "Abrir Busitos y Reportes", "Estados vacíos con explicación", async () => {
  const empty = await company("Vacía");
  const v = await open(empty.cookie);
  await v.go("/busitos");
  const bus = await visible(v.page.getByText("Todavía no hay busitos"));
  await v.go("/reportes");
  const rep = await visible(v.page.getByText("Sin movimientos en este periodo"));
  const file = await v.shot("vacio-reportes");
  await v.close();
  return [bus && rep, `busitos=${bus}, reportes=${rep}`, file];
});
await step("Estados", "Contable 1280px", "Rol sin edición de busitos", "Abrir Busitos", "Aviso de solo lectura y sin botones de edición", async () => {
  const v = await open(acc.cookie);
  await v.go("/busitos");
  const note = await visible(v.page.getByText("solo puede consultar"));
  const buttons = await v.page.getByRole("button", { name: /Nuevo busito|Editar busito/ }).count();
  const file = await v.shot("solo-lectura");
  await v.close();
  return [note && buttons === 0, `aviso=${note}, botones=${buttons}`, file];
});

await step("Configuración", "Administrador 1280px", "es-PA y USD por defecto", "Ver vista previa > cambiar a es-ES/EUR > guardar > volver", "Preferencias aplicadas y conservadas", async () => {
  await w.go("/configuracion");
  const locale = await w.page.getByLabel("Idioma y región").inputValue(), currency = await w.page.getByLabel("Moneda").inputValue();
  await w.page.getByLabel("Idioma y región").selectOption("es-ES");
  await w.page.getByLabel("Moneda").selectOption("EUR");
  await w.page.getByRole("button", { name: "Guardar preferencias" }).click();
  const saved = await visible(w.page.getByText("Preferencias guardadas"));
  await w.go("/configuracion");
  const kept = await w.page.getByLabel("Moneda").inputValue();
  await w.page.getByLabel("Idioma y región").selectOption("es-PA");
  await w.page.getByLabel("Moneda").selectOption("USD");
  await w.page.getByRole("button", { name: "Guardar preferencias" }).click();
  await w.page.getByText("Preferencias guardadas").waitFor();
  return [locale === "es-PA" && currency === "USD" && saved && kept === "EUR", `inicial=${locale}/${currency}, guardado=${saved}, tras recargar=${kept}`, "navegador"];
});
await step("Configuración", "Administrador 1280px", "Sesión iniciada", "Guardar preferencias con fallo del servidor", "Error visible y selección conservada", async () => {
  await w.go("/configuracion");
  await w.page.route("**/api/user/settings", (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Fallo controlado"}' }));
  await w.page.getByLabel("Moneda").selectOption("MXN");
  await w.page.getByRole("button", { name: "Guardar preferencias" }).click();
  const shown = await visible(w.page.getByText("Fallo controlado"));
  const kept = await w.page.getByLabel("Moneda").inputValue();
  await w.page.unroute("**/api/user/settings");
  return [shown && kept === "MXN", `error=${shown}, moneda=${kept}`, "navegador"];
});
await step("Configuración", "Contable 390px", "Contraseña vigente", "Contraseña actual errónea y luego correcta", "Primero error, después cambio", async () => {
  const v = await open(acc.cookie, 390);
  await v.go("/configuracion");
  await v.page.getByRole("button", { name: "Cambiar contraseña" }).click();
  const fill = async (current) => {
    await v.page.getByLabel("Contraseña actual", { exact: true }).fill(current);
    await v.page.getByLabel("Nueva contraseña", { exact: true }).fill(`${PW}x`);
    await v.page.getByLabel("Confirmar nueva contraseña", { exact: true }).fill(`${PW}x`);
    await v.page.getByRole("button", { name: "Cambiar contraseña" }).click();
  };
  await fill("Incorrecta1");
  const wrong = await visible(v.page.getByText("La contraseña actual es incorrecta"));
  await fill(PW);
  const done = await visible(v.page.getByText("Contraseña actualizada"));
  await v.close();
  return [wrong && done, `rechazo=${wrong}, cambio=${done}`, "navegador (sin captura para no registrar contraseñas)"];
});

// Un teclado en pantalla deja unos 430 px de alto útil. Es una emulación
const k = await open(org.cookie, 390, 430);
const fits = async (locator) => { const r = await locator.boundingBox(); return !!r && r.y >= 0 && r.y + r.height <= 430; };
for (const [name, path, openDialog, field, save] of [
  ["Registro rápido", "/dashboard", "Registrar", "Monto", "Guardar gasto"],
  ["Busito", "/busitos", "Nuevo busito", "Nombre", "Guardar busito"],
  ["Usuario", "/admin", "Agregar usuario", "Correo", "Crear usuario"],
]) {
  await step("Teclado", "Administrador 390x430", `${name}: alto reducido`, "Abrir el formulario y enfocar un campo", "Campo activo y guardar visibles", async () => {
    await k.go(path);
    await k.page.getByRole("button", { name: openDialog, exact: true }).click();
    const input = k.dialog.getByLabel(field);
    await input.focus();
    await input.scrollIntoViewIfNeeded();
    const a = await fits(input), b = await fits(k.dialog.getByRole("button", { name: save }));
    return [a && b, `campo=${a}, guardar=${b}`, await k.shot(`teclado-${path.slice(1)}`)];
  });
}
await step("Accesibilidad", "Administrador 1280px", "Diálogo de cierre", "Abrir y pulsar Escape", "Se cierra, no cambia nada y el foco regresa", async () => {
  await w.go("/admin");
  await w.page.getByLabel("Cerrar hasta").fill("2026-11-30");
  const button = w.page.getByRole("button", { name: "Revisar cierre" });
  await button.focus(); await w.page.keyboard.press("Enter");
  await w.dialog.waitFor();
  await w.page.keyboard.press("Escape");
  await w.dialog.waitFor({ state: "hidden" });
  const focused = await button.evaluate((el) => el === document.activeElement);
  const closed = (await call("GET", "/api/me", { cookie: org.cookie })).d.closedThrough;
  return [focused && closed === null, `foco devuelto=${focused}, cierre=${closed}`, "navegador"];
});
await k.close();
await w.close();
