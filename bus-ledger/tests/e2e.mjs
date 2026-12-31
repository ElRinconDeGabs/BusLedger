import { readFileSync } from "node:fs";
import { PNG, attach, balance, call, company, finish, open, step, tx, visible } from "./lib.mjs";

const NOV29 = "2026-11-29", NOV30 = "2026-11-30", DEC1 = "2026-12-01";
const money = (s) => s.replace(/\s/g, " ");
const csvFile = (lines) => ({ name: "movimientos.csv", mimeType: "text/csv", buffer: Buffer.from(["fecha,tipo,categoria,descripcion,busito,monto", ...lines].join("\n")) });
const importCsv = (cookie, lines, confirm = true) => call("POST", "/api/transactions/import", { cookie, body: { csv: csvFile(lines).buffer.toString(), confirm } });
const count = async (cookie, query = "") => (await call("GET", `/api/transactions?limit=1&${query}`, { cookie })).total;
const txs = async (cookie, query = "") => (await call("GET", `/api/transactions?${query}`, { cookie })).d;
const rowButton = (w, name) => w.page.viewportSize().width < 1024
  ? w.page.getByRole("button", { name: new RegExp(name) }).first()
  : w.page.getByRole("button", { name: `Acciones de ${name}`, exact: true });
const navLinks = async (w) => {
  if (w.page.viewportSize().width < 1024) {
    await w.page.getByRole("button", { name: "Abrir menú" }).click();
    const names = await w.dialog.getByRole("link").allInnerTexts();
    await w.page.keyboard.press("Escape");
    return names;
  }
  const nav = w.page.getByRole("navigation", { name: "Principal" });
  await nav.getByRole("button", { name: "Más" }).click();
  const names = await nav.getByRole("link").allInnerTexts();
  await w.page.keyboard.press("Escape");
  return names;
};

/* ───────── A. Administrador ───────── */
{
  const org = await company("Rutas Prueba A");
  const driver = await org.user("Chofer A", "USER");
  await org.user("Persona Rol", "USER");
  const b1 = await org.busito("Busito 1");
  await tx(org.cookie, { amount: 10, description: "gasto viejo", busitoId: b1, date: NOV29 });

  for (const width of [390, 1280]) {
    const w = await open(org.cookie, width);
    await step("A", `Administrador ${width}px`, "Empresa de prueba con 3 usuarios y 1 busito", "Abrir los módulos", "Todos cargan sin aviso de permiso", async () => {
      const seen = [];
      for (const [path, title] of [["/dashboard", "Inicio"], ["/transacciones", "Movimientos"], ["/cobros", "Cobros"], ["/busitos", "Busitos"], ["/reportes", "Reportes"], ["/importar", "Importar"], ["/admin", "Administración"], ["/configuracion", "Configuración"]]) {
        await w.go(path);
        if (await visible(w.page.getByRole("heading", { level: 1, name: title })) && !(await w.page.getByText("No tienes permiso").count())) seen.push(title);
      }
      return [seen.length === 8, `${seen.length}/8: ${seen.join(", ")}`, "navegador"];
    });
    await w.close();
  }

  const w = await open(org.cookie);
  await step("A", "Administrador 1280px", "Persona Rol es usuario de busito", "Gestionar > elegir Contable > Guardar rol", "El rol queda como CONTABLE", async () => {
    await w.go("/admin");
    await w.page.getByRole("button", { name: "Gestionar Persona Rol" }).click();
    await w.dialog.getByLabel("Rol").selectOption("CONTABLE");
    await w.dialog.getByRole("button", { name: "Guardar rol" }).click();
    await w.page.waitForTimeout(800);
    const user = (await call("GET", "/api/admin/users", { cookie: org.cookie })).d.find((u) => u.name === "Persona Rol");
    return [user.role === "CONTABLE", `rol=${user.role}`, await w.shot("a-rol")];
  });
  await step("A", "Administrador 1280px", "Busito 1 a cargo del administrador", "Gestionar Chofer A > Asignar Busito 1", "Chofer A queda como responsable", async () => {
    await w.go("/admin");
    await w.page.getByRole("button", { name: "Gestionar Chofer A" }).click();
    await w.dialog.getByLabel("Hacer responsable de").selectOption(String(b1));
    await w.dialog.getByRole("button", { name: "Asignar" }).click();
    await w.page.waitForTimeout(800);
    const bus = (await call("GET", "/api/busitos", { cookie: org.cookie })).d[0];
    return [bus.userId === driver.id && bus.name === "Busito 1", `responsable=${bus.user.name}`, await w.shot("a-unidad")];
  });
  const closedNow = async () => (await call("GET", "/api/me", { cookie: org.cookie })).d.closedThrough;
  const preview = async () => {
    await w.go("/admin");
    await w.page.getByLabel("Cerrar hasta").fill(NOV30);
    await w.page.getByRole("button", { name: "Revisar cierre" }).click();
  };
  await step("A", "Administrador 1280px", "Sin periodos cerrados", "Cerrar hasta 30 nov > Revisar cierre > Cancelar", "Muestra vigente, nueva fecha e impacto; cancelar no cambia nada", async () => {
    await preview();
    await w.dialog.getByText("Ninguno").waitFor();
    const text = money(await w.dialog.innerText());
    const file = await w.shot("a-cierre-vista-previa");
    await w.dialog.getByRole("button", { name: "Cancelar" }).click();
    const after = await closedNow();
    const complete = ["Ninguno", "30 nov 2026", "Movimientos hasta esa fecha", "Nadie podrá"].every((t) => text.includes(t));
    return [complete && after === null, `diálogo completo=${complete}, cierre=${after}`, file];
  });
  await step("A", "Administrador 1280px", "Empresa desechable sin cierre", "Revisar cierre > confirmar", "Queda cerrado hasta el 30 nov 2026", async () => {
    await preview();
    await w.dialog.getByRole("button", { name: /Cerrar hasta el 30 nov 2026/ }).click();
    await w.dialog.waitFor({ state: "hidden" });
    const after = await closedNow();
    return [after?.startsWith(NOV30), `cierre=${after}`, await w.shot("a-cierre-hecho")];
  });
  await step("A", "Administrador 1280px", "Cerrado hasta el 30 nov", "Reabrir periodos (función que ya existía) > confirmar", "Sin cierre", async () => {
    await w.page.getByRole("button", { name: "Reabrir periodos" }).click();
    await w.dialog.getByRole("button", { name: "Reabrir", exact: true }).click();
    await w.dialog.waitFor({ state: "hidden" });
    const after = await closedNow();
    return [after === null, `cierre=${after}`, "navegador"];
  });
  await w.close();
}

/* ───────── B. Asistente ───────── */
{
  const org = await company("Rutas Prueba B");
  const asst = await org.user("Asistente B", "OFICINA");
  await org.busito("Busito 1");
  await call("POST", "/api/services/billing", { cookie: org.cookie, body: { action: "saveService", name: "Colegio Uno", kind: "ESCUELA", payer: "CLIENTE", calc: "FIJO", frequency: "MENSUAL", amount: 1500 } });
  const serviceId = (await call("GET", "/api/services/billing", { cookie: org.cookie })).d[0].id;
  await call("POST", "/api/services/billing", { cookie: org.cookie, body: { action: "generate", serviceId, period: "2026-12" } });

  for (const width of [390, 1280]) {
    const w = await open(asst.cookie, width);
    const note = `Peaje ${width}`;
    await step("B", `Asistente ${width}px`, "Sin ese movimiento", "Registrar > gasto 12.50 de peaje", "Se guarda una sola vez", async () => {
      await w.go("/dashboard");
      await w.page.getByRole("button", { name: "Registrar", exact: true }).click();
      await w.dialog.getByLabel("Monto").fill("12.50");
      await w.dialog.getByLabel("Categoría").selectOption("peaje");
      await w.dialog.getByRole("button", { name: "Más detalles" }).click();
      await w.dialog.getByLabel("Descripción").fill(note);
      await w.dialog.getByRole("button", { name: "Guardar gasto" }).click();
      await w.dialog.getByText("Gasto guardado").waitFor();
      const n = await count(org.cookie, `search=${encodeURIComponent(note)}`);
      return [n === 1, `${n} movimiento(s)`, await w.shot(`b-registro-${width}`)];
    });

    await step("B", `Asistente ${width}px`, "CSV con una fila de fecha 32 dic", "Importar > elegir archivo", "1 válida, 1 con error, fila y causa; nada guardado", async () => {
      const before = await count(org.cookie);
      await w.go("/importar");
      await w.page.locator("input[type=file]").first().setInputFiles(csvFile([`2026-12-27,GASTO,combustible,Diesel ${width},Busito 1,92.00`, `2026-12-32,GASTO,mantenimiento,Frenos ${width},,240`]));
      await w.page.getByText("2 filas · 1 válidas · 1 con error").waitFor();
      const causes = await visible(w.page.getByText("fecha inválida").locator("visible=true"));
      const canImport = await w.page.getByRole("button", { name: /^Importar \d/ }).count();
      const after = await count(org.cookie);
      return [causes && !canImport && before === after, `causa=${causes}, botón importar=${canImport}, guardados=${after - before}`, await w.shot(`importar-${width}`)];
    });

    await step("B", `Asistente ${width}px`, "Revisión con error", "Volver a cargar el CSV corregido > confirmar con doble clic", "Se guardan 2 y solo una vez", async () => {
      const before = await count(org.cookie);
      await w.page.locator("input[type=file]").first().setInputFiles(csvFile([`2026-12-27,GASTO,combustible,Diesel ${width},Busito 1,92.00`, `2026-12-29,GASTO,mantenimiento,Frenos ${width},,240`]));
      await w.page.getByRole("button", { name: "Importar 2 movimientos" }).click();
      const summary = money(await w.dialog.innerText());
      await w.dialog.getByRole("button", { name: "Guardar movimientos" }).dblclick();
      await w.page.getByText("Se guardaron 2 movimientos").waitFor();
      await w.page.waitForTimeout(600);
      const added = (await count(org.cookie)) - before;
      return [added === 2 && summary.includes("todos o ninguno"), `guardados=${added}`, await w.shot(`b-importado-${width}`)];
    });
    await w.close();
  }

  const w = await open(asst.cookie);
  await step("B", "Asistente 1280px", "Cargo de 1,500.00 sin pagos", "Cobros > Registrar pago de 500", "Saldo 1,000.00 y un ingreso de la empresa", async () => {
    await w.go("/cobros");
    await w.page.getByRole("button", { name: /Colegio Uno/ }).first().click();
    await w.page.getByRole("button", { name: "Registrar pago" }).first().click();
    await w.dialog.getByLabel("Monto recibido").fill("500");
    await w.dialog.getByRole("button", { name: "Guardar pago" }).click();
    await w.dialog.waitFor({ state: "hidden" });
    const pay = await txs(org.cookie, "search=Pago");
    const owed = (await call("GET", "/api/services/billing", { cookie: org.cookie })).d[0].balance;
    return [pay.length === 1 && pay[0].busito === null && owed === 1000, `ingresos=${pay.length}, busito=${pay[0]?.busito}, saldo=${owed}`, await w.shot("b-abono")];
  });
  await step("B", "Asistente 1280px", "Movimiento pendiente", "Abrir su detalle", "Sin opciones de revisar, observar ni anular", async () => {
    await w.go("/transacciones");
    await rowButton(w, "Peaje 1280").click();
    const text = await w.dialog.innerText();
    const found = ["Marcar como revisado", "Observar", "Anular movimiento"].filter((t) => text.includes(t));
    return [found.length === 0 && text.includes("Editar movimiento"), `opciones prohibidas=[${found}]`, await w.shot("b-detalle")];
  });
  await step("B", "Asistente (servidor)", "Movimiento pendiente", "POST /void y PUT review=REVISADO", "403 al anular; la revisión no cambia", async () => {
    const t = (await txs(org.cookie, "search=Peaje 1280"))[0];
    const voided = (await call("POST", `/api/transactions/${t.id}/void`, { cookie: asst.cookie, body: { reason: "prueba" } })).s;
    await call("PUT", `/api/transactions/${t.id}`, { cookie: asst.cookie, body: { review: "REVISADO" } });
    const now = (await txs(org.cookie, "search=Peaje 1280"))[0];
    return [voided === 403 && now.review === "PENDIENTE" && !now.voidedAt, `anular=${voided}, review=${now.review}`];
  });
  await w.close();
}

/* ───────── C. Contable ───────── */
{
  const org = await company("Rutas Prueba C");
  const acc = await org.user("Contable C", "CONTABLE");
  await tx(org.cookie, { amount: 100, description: "Observado C", date: "2026-12-20" });
  await tx(org.cookie, { amount: 40, description: "Corregir C", date: "2026-12-21" });
  await tx(org.cookie, { amount: 25, description: "Anular C", date: "2026-12-22" });
  await tx(org.cookie, { amount: 500, description: "Ingreso C", type: "INGRESO", date: "2026-12-23" });

  for (const width of [390, 1280]) {
    const w = await open(acc.cookie, width);
    await step("C", `Contable ${width}px`, "Movimiento pendiente", "Observar sin motivo", "Falla y lo explica", async () => {
      await w.go("/transacciones");
      await rowButton(w, "Observado C").click();
      await w.dialog.getByRole("button", { name: "Observar" }).click();
      await w.dialog.getByRole("button", { name: "Guardar observación" }).click();
      const shown = await visible(w.dialog.getByText("Escribe qué falta o qué está mal."));
      const review = (await txs(org.cookie, "search=Observado C"))[0].review;
      return [shown, `mensaje=${shown}, review=${review}`, await w.shot(`c-sin-motivo-${width}`)];
    });
    await step("C", `Contable ${width}px`, "Diálogo de observación abierto", "Escribir motivo > guardar > historial", "El motivo queda en el historial", async () => {
      await w.dialog.getByLabel("Motivo de la observación").fill(`Falta la factura ${width}`);
      await w.dialog.getByRole("button", { name: "Guardar observación" }).click();
      await w.dialog.getByRole("button", { name: "Ver historial" }).click();
      const shown = await visible(w.dialog.getByText(`Falta la factura ${width}`));
      return [shown, `en historial=${shown}`, await w.shot(`c-historial-${width}`)];
    });
    await w.close();
  }

  const w = await open(acc.cookie);
  await step("C", "Contable 1280px", "Gasto de 40.00", "Editar monto a 45 > marcar revisado", "45.00 y REVISADO", async () => {
    await w.go("/transacciones");
    await rowButton(w, "Corregir C").click();
    await w.dialog.getByRole("button", { name: "Editar movimiento" }).click();
    await w.dialog.getByLabel("Monto").fill("45");
    await w.dialog.getByRole("button", { name: "Guardar cambios" }).click();
    await w.dialog.getByRole("button", { name: "Marcar como revisado" }).click();
    await w.page.waitForTimeout(800);
    const t = (await txs(org.cookie, "search=Corregir C"))[0];
    return [t.amount === 45 && t.review === "REVISADO", `monto=${t.amount}, review=${t.review}`, await w.shot("c-revisado")];
  });
  await step("C", "Contable 1280px", "Balance con el gasto de 25.00", "Anular > restaurar > restaurar otra vez", "Sube 25 una vez y vuelve al original una sola vez", async () => {
    const start = await balance(org.cookie);
    await w.go("/transacciones");
    await rowButton(w, "Anular C").click();
    await w.dialog.getByRole("button", { name: "Anular movimiento" }).click();
    await w.dialog.getByLabel("Motivo").fill("Factura repetida");
    await w.dialog.getByRole("button", { name: "Anular gasto" }).click();
    await w.dialog.getByRole("button", { name: "Restaurar movimiento" }).waitFor();
    const voided = await balance(org.cookie);
    await w.shot("c-anulado");
    await w.dialog.getByRole("button", { name: "Restaurar movimiento" }).click();
    await w.dialog.getByRole("button", { name: "Restaurar", exact: true }).click();
    await w.dialog.getByRole("button", { name: "Anular movimiento" }).waitFor();
    const restored = await balance(org.cookie);
    const t = (await txs(org.cookie, "search=Anular C"))[0];
    const again = (await call("POST", `/api/transactions/${t.id}/void`, { cookie: acc.cookie, body: { restore: true } })).s;
    const end = await balance(org.cookie);
    return [voided - start === 25 && restored === start && again === 400 && end === start, `inicio=${start}, anulado=${voided}, restaurado=${restored}, 2.ª restauración=${again}, final=${end}`, "navegador + API"];
  });
  await w.close();
}

/* ───────── D. Usuario de busito ───────── */
{
  const org = await company("Rutas Prueba D");
  const drv = await org.user("Chofer D", "USER");
  const b1 = await org.busito("Busito 1", drv.id);
  const b2 = await org.busito("Busito 2");
  const general = (await tx(org.cookie, { amount: 900, description: "Cuenta general D", date: "2026-12-10" })).d.id;
  const other = (await tx(org.cookie, { amount: 77, description: "Gasto de Busito 2", busitoId: b2, date: "2026-12-11" })).d.id;
  await tx(drv.cookie, { amount: 33, description: "Gasto del chofer", busitoId: b1, date: "2026-12-12", category: "combustible" });
  await attach(org.cookie, other);

  for (const width of [390, 1280]) {
    const w = await open(drv.cookie, width);
    await step("D", `Usuario de busito ${width}px`, "Asignado solo a Busito 1", "Abrir el menú", "Sin Cobros, Importar ni Administración", async () => {
      await w.go("/dashboard");
      const names = await navLinks(w);
      const bad = names.filter((n) => ["Cobros", "Importar", "Administración"].includes(n));
      return [bad.length === 0 && names.includes("Busitos"), names.join(", "), "navegador"];
    });
    await step("D", `Usuario de busito ${width}px`, "Dos busitos en la empresa", "Busitos, Movimientos y Reportes", "Solo Busito 1 y sus movimientos", async () => {
      const leaks = [];
      for (const path of ["/busitos", `/busitos?id=${b1}`, "/transacciones", "/reportes", "/dashboard"]) {
        await w.go(path);
        const body = await w.page.locator("main").innerText();
        for (const t of ["Busito 2", "Cuenta general D", "900.00"]) if (body.includes(t)) leaks.push(`${path}: ${t}`);
      }
      await w.go(`/busitos?id=${b1}`);
      const own = await visible(w.page.getByText("Gasto del chofer"));
      return [own && leaks.length === 0, `propio=${own}, fugas=[${leaks}]`, await w.shot(`d-busito-${width}`)];
    });
    await w.close();
  }
  const w = await open(drv.cookie);
  await step("D", "Usuario de busito 1280px", "Reporte de sus movimientos", "Exportar CSV", "Solo su gasto de 33.00", async () => {
    await w.go("/reportes");
    const [download] = await Promise.all([w.page.waitForEvent("download"), w.page.getByRole("button", { name: "Exportar CSV" }).click()]);
    const lines = readFileSync(await download.path(), "utf8").trim().split("\r\n");
    return [lines.length === 2 && lines[1].includes("Gasto del chofer") && lines[1].includes("33.00"), `${lines.length - 1} fila(s): ${lines[1]}`, "CSV descargado"];
  });
  await step("D", "Usuario de busito 1280px", "Sin permiso de administrar", "Abrir /admin e /importar por URL", "Aviso de permiso", async () => {
    const seen = [];
    for (const path of ["/admin", "/importar"]) { await w.go(path); seen.push(await visible(w.page.getByText("No tienes permiso"))); }
    return [seen.every(Boolean), seen.join(","), await w.shot("d-sin-permiso")];
  });
  await w.close();
  await step("D", "Usuario de busito (servidor)", "Ids de recursos ajenos", "Pedir o cambiar lo de Busito 2 y la cuenta general", "Todo rechazado", async () => {
    const c = drv.cookie;
    const got = {
      crearEnB2: (await tx(c, { amount: 1, description: "xx", busitoId: b2 })).s,
      crearSinBusito: (await tx(c, { amount: 1, description: "xx" })).s,
      verB2: (await call("GET", `/api/busitos/${b2}`, { cookie: c })).s,
      editarAjeno: (await call("PUT", `/api/transactions/${other}`, { cookie: c, body: { amount: 1 } })).s,
      historialAjeno: (await call("GET", `/api/transactions/${general}/history`, { cookie: c })).s,
      facturaAjena: (await call("GET", `/api/transactions/${other}/attachment`, { cookie: c })).s,
      importar: (await importCsv(c, ["2026-12-01,GASTO,,xx,,1"])).s,
      cobros: (await call("GET", "/api/services/billing", { cookie: c })).s,
      usuarios: (await call("GET", "/api/admin/users", { cookie: c })).s,
      filtroB2: (await txs(c, `busitoId=${b2}`)).length,
      filtroEmpresa: (await txs(c, "busitoId=none")).length,
      total: (await call("GET", "/api/dashboard/summary", { cookie: c })).d.totals.egresos,
    };
    const ok = got.crearEnB2 === 400 && got.crearSinBusito === 400 && got.verB2 === 404 && got.editarAjeno === 404 && got.historialAjeno === 404 && got.facturaAjena === 404 && got.importar === 403 && got.cobros === 403 && got.usuarios === 403 && got.filtroB2 === 0 && got.filtroEmpresa === 0 && got.total === 33;
    return [ok, JSON.stringify(got)];
  });
}

/* ───────── E. Periodo cerrado ───────── */
{
  const org = await company("Rutas Prueba E");
  const b1 = await org.busito("Busito 1");
  const make = async (description, date) => (await tx(org.cookie, { amount: 100, description, date, busitoId: b1 })).d.id;
  const n29 = await make("Nov29 E", NOV29), n30 = await make("Nov30 E", NOV30), d1 = await make("Dic1 E", DEC1);
  const nVoid = await make("Anulado E", NOV29);
  await call("POST", `/api/transactions/${nVoid}/void`, { cookie: org.cookie, body: { reason: "antes de cerrar" } });
  await call("POST", "/api/services/billing", { cookie: org.cookie, body: { action: "saveService", name: "Colegio E", kind: "ESCUELA", payer: "CLIENTE", calc: "FIJO", frequency: "MENSUAL", amount: 300 } });
  const serviceId = (await call("GET", "/api/services/billing", { cookie: org.cookie })).d[0].id;
  await call("POST", "/api/services/billing", { cookie: org.cookie, body: { action: "generate", serviceId, period: "2026-12" } });
  const chargeId = (await call("GET", "/api/services/billing", { cookie: org.cookie })).d[0].charges[0].id;
  await call("POST", "/api/services/billing", { cookie: org.cookie, body: { action: "generate", serviceId, period: "2026-11" } });
  const novCharge = (await call("GET", "/api/services/billing", { cookie: org.cookie })).d[0].charges.find((x) => x.period === "2026-11").id;
  await call("PATCH", "/api/admin/organization", { cookie: org.cookie, body: { closedThrough: NOV30 } });
  const c = org.cookie;
  const bill = async (body) => (await call("POST", "/api/services/billing", { cookie: c, body })).s;
  const charges = async () => (await call("GET", "/api/services/billing", { cookie: c })).d[0].charges.map((x) => [x.id, x.amount, x.voidedAt]);
  const snapshot = async () => JSON.stringify({ charges: await charges(), rows: (await txs(c)).map((t) => [t.id, t.amount, t.date, t.review, t.voidedAt, t.hasAttachment]), bal: await balance(c) });
  const before = await snapshot();
  const put = async (id, body) => (await call("PUT", `/api/transactions/${id}`, { cookie: c, body })).s;
  const voidOp = async (id, body) => (await call("POST", `/api/transactions/${id}/void`, { cookie: c, body })).s;
  const pay = async (date) => (await call("POST", "/api/services/billing", { cookie: c, body: { action: "pay", chargeId, amount: 50, date } })).s;

  const cases = [
    ["crear 29 y 30 nov", async () => [(await tx(c, { amount: 1, description: "xx", date: NOV29 })).s, (await tx(c, { amount: 1, description: "xx", date: NOV30 })).s]],
    ["editar 29 y 30 nov", async () => [await put(n29, { amount: 1 }), await put(n30, { amount: 1 })]],
    ["mover 1 dic a nov y nov a dic", async () => [await put(d1, { date: NOV30 }), await put(n30, { date: DEC1 })]],
    ["adjuntar en 29 y 30 nov", async () => [(await attach(c, n29)).s, (await attach(c, n30)).s]],
    ["revisar y observar nov", async () => [await put(n30, { review: "REVISADO" }), await put(n29, { review: "OBSERVADO", reviewNote: "x" })]],
    ["anular nov y restaurar anulado de nov", async () => [await voidOp(n30, { reason: "prueba" }), await voidOp(nVoid, { restore: true })]],
    ["importar con una fila de nov", async () => [(await importCsv(c, [`${NOV30},GASTO,,Fila nov,,5`, `${DEC1},GASTO,,Fila dic,,5`])).s]],
    ["pago fechado 30 nov", async () => [await pay(NOV30)]],
    ["revisar y generar cargo de oct", async () => [await bill({ action: "preview", serviceId, period: "2026-10" }), await bill({ action: "generate", serviceId, period: "2026-10" })]],
    ["anular cargo de nov", async () => [await bill({ action: "voidCharge", chargeId: novCharge, reason: "prueba" })]],
  ];
  for (const [name, run] of cases) {
    await step("E", "Administrador (servidor)", "Cerrado hasta el 30 nov 2026", name, "Rechazado con 400", async () => {
      const codes = await run();
      return [codes.every((s) => s === 400), codes.join(", ")];
    });
  }
  await step("E", "Administrador (servidor)", "Tras todos los intentos restringidos", "Comparar registros y saldo", "Sin cambios", async () => {
    const same = (await snapshot()) === before;
    return [same, same ? `idénticos, saldo=${await balance(c)}` : "cambiaron"];
  });
  await step("E", "Administrador (servidor)", "Diciembre abierto", "Crear, editar, adjuntar, revisar, anular, restaurar, importar y cobrar el 1 dic", "Todo aceptado", async () => {
    const codes = [(await tx(c, { amount: 1, description: "xx", date: DEC1 })).s, await put(d1, { amount: 101 }), (await attach(c, d1)).s, await put(d1, { review: "REVISADO" }),
      await voidOp(d1, { reason: "prueba" }), await voidOp(d1, { restore: true }), (await importCsv(c, [`${DEC1},GASTO,,Fila dic,,5`])).s, await pay(DEC1)];
    return [codes.join() === "201,200,201,200,200,200,201,200", codes.join(", ")];
  });
  await step("E", "Administrador (servidor)", "Cerrado hasta el 30 nov 2026", "Generar y anular un cargo de ene 2027; cobrar la deuda de nov con fecha 1 dic", "Todo aceptado", async () => {
    const made = await bill({ action: "generate", serviceId, period: "2027-01" });
    const id = (await charges()).length && (await call("GET", "/api/services/billing", { cookie: c })).d[0].charges.find((x) => x.period === "2027-01").id;
    const codes = [made, await bill({ action: "voidCharge", chargeId: id, reason: "prueba" }), await bill({ action: "pay", chargeId: novCharge, amount: 50, date: DEC1 })];
    return [codes.join() === "200,200,200", codes.join(", ")];
  });
  for (const width of [390, 1280]) {
    const w = await open(c, width);
    await step("E", `Administrador ${width}px`, "Cargos de nov y dic sin pagos o con pagos", "Abrir Cobros", "Nov marcado como periodo cerrado, sin anular", async () => {
      await w.go("/cobros");
      await w.page.getByRole("button", { name: /Colegio E/ }).first().click();
      const row = w.page.locator("tbody tr").filter({ hasText: "nov 2026" });
      const marked = await visible(row.getByText("Periodo cerrado"));
      const voidable = await row.getByRole("button", { name: "Anular cobro" }).count();
      return [marked && voidable === 0, `aviso=${marked}, anular=${voidable}`, await w.shot(`e-cobros-${width}`)];
    });
    await step("E", `Administrador ${width}px`, "Movimiento del 30 nov", "Abrir su detalle", "Solo lectura, sin editar, adjuntar ni anular", async () => {
      await w.go("/transacciones");
      await rowButton(w, "Nov30 E").click();
      const text = await w.dialog.innerText();
      const actions = ["Editar movimiento", "Adjuntar factura", "Anular movimiento", "Marcar como revisado"].filter((t) => text.includes(t));
      return [text.includes("Periodo cerrado") && actions.length === 0, `aviso=${text.includes("Periodo cerrado")}, acciones=[${actions}]`, await w.shot(`e-detalle-${width}`)];
    });
    await step("E", `Administrador ${width}px`, "CSV con fila en periodo cerrado", "Importar > revisar", "Señala la fila y no permite confirmar", async () => {
      await w.page.keyboard.press("Escape");
      await w.go("/importar");
      await w.page.locator("input[type=file]").first().setInputFiles(csvFile([`${NOV30},GASTO,,Fila cerrada,,5`]));
      const shown = await visible(w.page.getByText("el periodo de esa fecha está cerrado").locator("visible=true"));
      const button = await w.page.getByRole("button", { name: /^Importar \d/ }).count();
      return [shown && button === 0, `causa=${shown}, botón=${button}`, await w.shot(`e-importar-${width}`)];
    });
    await w.close();
  }
}

/* ───────── F. Reintento de factura ───────── */
for (const [label, width, failure, double] of [["respuesta 500", 390, "500", false], ["fallo de red", 1280, "abort", false], ["doble clic y 500", 1280, "500", true]]) {
  const org = await company(`Rutas Prueba F ${label}`);
  const b1 = await org.busito("Busito 1");
  const w = await open(org.cookie, width);
  let uploads = 0, creations = 0;
  await w.page.route("**/api/transactions/*/attachment", (route) => {
    if (route.request().method() !== "POST" || ++uploads > 1) return route.continue();
    return failure === "abort" ? route.abort() : route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Fallo controlado" }) });
  });
  w.page.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/transactions") creations++; });

  await step("F", `Administrador ${width}px (${label})`, "Sin movimientos; la primera subida fallará", "Gasto 85.50 en Busito 1 con factura > guardar", "Un gasto, aviso de factura pendiente y reintento", async () => {
    await w.go("/dashboard");
    await w.page.getByRole("button", { name: "Registrar", exact: true }).click();
    await w.dialog.getByLabel("Monto").fill("85.50");
    await w.dialog.getByLabel("Categoría").selectOption("combustible");
    await w.dialog.getByLabel(/^Busito/).selectOption(String(b1));
    await w.dialog.locator("input[type=file]").last().setInputFiles({ name: "factura.png", mimeType: "image/png", buffer: PNG });
    const save = w.dialog.getByRole("button", { name: "Guardar gasto" });
    await (double ? save.dblclick() : save.click());
    await w.dialog.getByRole("button", { name: "Reintentar factura" }).waitFor();
    const warned = await visible(w.dialog.getByText("El gasto se guardó, pero la factura no"));
    const list = await txs(org.cookie);
    return [warned && list.length === 1 && !list[0].hasAttachment, `aviso=${warned}, gastos=${list.length}, id=${list[0]?.id}`, await w.shot(`f-pendiente-${width}-${failure}${double ? "-doble" : ""}`)];
  });
  await step("F", `Administrador ${width}px (${label})`, "Gasto guardado sin factura", "Reintentar factura > recargar > Sin factura", "Un solo gasto, la factura abre y ya no está en Sin factura", async () => {
    await w.dialog.getByRole("button", { name: "Reintentar factura" }).click();
    await w.dialog.getByText("Gasto guardado").waitFor();
    await w.go("/transacciones?ver=SIN_FACTURA");
    const gone = await visible(w.page.getByText("Nada coincide"));
    const list = await txs(org.cookie);
    const file = await call("GET", `/api/transactions/${list[0].id}/attachment`, { cookie: org.cookie });
    const ok = list.length === 1 && creations === 1 && gone && file.s === 200 && file.type === "image/png" && file.d.equals(PNG);
    return [ok, `gastos=${list.length}, altas enviadas=${creations}, factura=${file.s} ${file.type}, fuera de Sin factura=${gone}`, await w.shot(`f-resuelto-${width}-${failure}${double ? "-doble" : ""}`)];
  });
  await w.close();
}

/* ───────── G. Paginación ───────── */
{
  const org = await company("Rutas Prueba G");
  const rows = (prefix, n) => Array.from({ length: n }, (_, i) => `2026-12-15,GASTO,,${prefix} ${String(i + 1).padStart(3, "0")},,1`);
  await importCsv(org.cookie, rows("PAG", 51));
  await importCsv(org.cookie, rows("MEDIO", 50));
  await importCsv(org.cookie, rows("GRANDE", 101));
  for (const [term, total] of [["NADA", 0], ["MEDIO", 50], ["PAG", 51], ["GRANDE", 101]]) {
    await step("G", "Administrador (servidor)", `${total} resultados con la misma fecha`, `Paginar de 50 en 50 el filtro ${term}`, "Sin ids omitidos ni repetidos, en orden estable", async () => {
      const ids = [], sizes = [];
      for (let p = 1; p <= Math.max(1, Math.ceil(total / 50)); p++) {
        const r = await call("GET", `/api/transactions?search=${term}&limit=50&page=${p}`, { cookie: org.cookie });
        sizes.push(r.d.length); ids.push(...r.d.map((t) => t.id));
      }
      const ordered = ids.every((id, i) => i === 0 || id < ids[i - 1]);
      return [ids.length === total && new Set(ids).size === total && ordered, `páginas=${sizes.join("+")}, únicos=${new Set(ids).size}, orden=${ordered}`];
    });
  }
  const w = await open(org.cookie);
  const pager = async (text) => visible(w.page.getByText(text, { exact: true }));
  const search = () => w.page.getByRole("searchbox");
  await step("G", "Administrador 1280px", "Lista de 51", "Buscar PAG > página 2 > abrir el último > cerrar", "Conserva filtro, página y posición", async () => {
    await w.go("/transacciones");
    await search().fill("PAG");
    const first = await pager("1 a 50 de 51 movimientos");
    await w.page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await rowButton(w, "PAG 002").scrollIntoViewIfNeeded();
    const y1 = await w.page.evaluate(() => scrollY);
    await rowButton(w, "PAG 002").click();
    await w.dialog.getByRole("button", { name: "Cerrar" }).click();
    const y2 = await w.page.evaluate(() => scrollY);
    await w.page.getByRole("button", { name: "Página siguiente" }).click();
    const second = await pager("51 a 51 de 51 movimientos");
    await rowButton(w, "PAG 001").click();
    await w.dialog.getByRole("button", { name: "Cerrar" }).click();
    const kept = await pager("51 a 51 de 51 movimientos");
    const value = await search().inputValue();
    return [first && second && kept && value === "PAG" && y1 === y2, `pág1=${first}, pág2=${second}, tras cerrar=${kept}, filtro=${value}, scroll ${y1}→${y2}`, await w.shot("g-pagina2")];
  });
  await step("G", "Administrador 1280px", "En la página 2", "Cambiar el filtro a uno con 1 resultado", "Vuelve a la página 1", async () => {
    await search().fill("PAG 001");
    const ok = await pager("1 a 1 de 1 movimientos");
    return [ok, `1 de 1=${ok}`, "navegador"];
  });
  await step("G", "Administrador 1280px", "Por revisar, página 2 con un solo movimiento", "Anular ese movimiento", "Regresa a una página válida", async () => {
    await w.go("/transacciones?ver=PENDIENTE");
    await search().fill("PAG");
    await pager("1 a 50 de 51 movimientos");
    await w.page.getByRole("button", { name: "Página siguiente" }).click();
    await rowButton(w, "PAG 001").click();
    await w.dialog.getByRole("button", { name: "Anular movimiento" }).click();
    await w.dialog.getByLabel("Motivo").fill("paginación");
    await w.dialog.getByRole("button", { name: "Anular gasto" }).click();
    await w.page.waitForTimeout(500);
    await w.page.keyboard.press("Escape");
    const ok = await pager("1 a 50 de 50 movimientos");
    return [ok, `1 a 50 de 50=${ok}`, await w.shot("g-pagina-valida")];
  });
  await w.close();
}

/* ───────── H. Conciliación ───────── */
{
  const org = await company("Rutas Prueba H");
  const b1 = await org.busito("Busito 1");
  const b2 = await org.busito("Busito 2");
  await call("POST", "/api/services/billing", { cookie: org.cookie, body: { action: "saveService", name: "Colegio H", kind: "ESCUELA", payer: "CLIENTE", calc: "FIJO", frequency: "MENSUAL", amount: 1500 } });
  const serviceId = (await call("GET", "/api/services/billing", { cookie: org.cookie })).d[0].id;
  await tx(org.cookie, { amount: 1500, description: "Ingreso H", type: "INGRESO", date: "2026-12-05" });
  await tx(org.cookie, { amount: 685.5, description: "Gasto B1", busitoId: b1, date: "2026-12-10", category: "combustible" });
  await tx(org.cookie, { amount: 332, description: "Gasto B2", busitoId: b2, date: "2026-12-11", category: "mantenimiento" });
  const bill = (body) => call("POST", "/api/services/billing", { cookie: org.cookie, body });
  const owed = async () => (await call("GET", "/api/services/billing", { cookie: org.cookie })).d[0];

  await step("H", "Administrador (servidor)", "Ingresos 1,500.00 y gastos 1,017.50", "Consultar el resumen", "Balance 482.50", async () => {
    const b = await balance(org.cookie);
    return [b === 482.5, `balance=${b}`];
  });
  await step("H", "Administrador (servidor)", "Balance 482.50", "Generar un cargo de 1,500.00", "Por cobrar 1,500.00 y balance igual", async () => {
    await bill({ action: "generate", serviceId, period: "2026-12" });
    const b = await balance(org.cookie), o = (await owed()).balance;
    return [b === 482.5 && o === 1500, `balance=${b}, por cobrar=${o}`];
  });
  await step("H", "Administrador (servidor)", "Cliente inactivo con deuda", "Abonar 500 e intentar generar otro cargo", "Un ingreso de empresa, pendiente 1,000.00, sin cargos nuevos", async () => {
    await bill({ action: "saveService", id: serviceId, name: "Colegio H", kind: "ESCUELA", payer: "CLIENTE", calc: "FIJO", frequency: "MENSUAL", amount: 1500, active: false });
    const chargeId = (await owed()).charges[0].id;
    const paid = (await bill({ action: "pay", chargeId, amount: 500, date: "2026-12-20" })).s;
    const blocked = (await bill({ action: "generate", serviceId, period: "2027-01" })).s;
    const pays = await txs(org.cookie, "search=Pago");
    const o = await owed();
    return [paid === 200 && blocked === 400 && pays.length === 1 && pays[0].busito === null && o.balance === 1000 && o.charges.length === 1, `pago=${paid}, generar=${blocked}, ingresos=${pays.length}, pendiente=${o.balance}, cargos=${o.charges.length}`];
  });
  for (const width of [390, 1280]) {
    const w = await open(org.cookie, width);
    await step("H", `Administrador ${width}px`, "Balance 982.50 tras el abono; por cobrar 1,000.00", "Abrir Reportes y exportar CSV", "Meses, unidades y CSV concilian; por cobrar aparte", async () => {
      await w.go("/reportes");
      await w.page.getByText("Balance del periodo").waitFor();
      const text = money(await w.page.locator("main").innerText());
      const [download] = await Promise.all([w.page.waitForEvent("download"), w.page.getByRole("button", { name: "Exportar CSV" }).click()]);
      const lines = readFileSync(await download.path(), "utf8").trim().split("\r\n").slice(1).map((l) => l.slice(1, -1).split('","'));
      const net = lines.reduce((s, l) => s + Math.round(Number(l[5]) * 100) * (l[1] === "INGRESO" ? 1 : -1), 0) / 100;
      const shown = ["$982.50", "$2,000.00", "$1,017.50", "$685.50", "$332.00", "$1,000.00"].filter((v) => !text.includes(v));
      return [net === 982.5 && lines.length === 4 && shown.length === 0, `CSV=${net} en ${lines.length} filas, cifras ausentes=[${shown}]`, await w.shot(`reportes-${width}`)];
    });
    await step("H", `Administrador ${width}px`, "Reporte con alcance total", "Elegir alcance Busito 1", "Vista y CSV muestran solo sus 685.50", async () => {
      await w.page.getByLabel("Alcance").selectOption(String(b1));
      await w.page.getByText("−$685.50").first().waitFor().catch(() => {});
      await w.page.waitForTimeout(600);
      const [download] = await Promise.all([w.page.waitForEvent("download"), w.page.getByRole("button", { name: "Exportar CSV" }).click()]);
      const lines = readFileSync(await download.path(), "utf8").trim().split("\r\n");
      return [lines.length === 2 && lines[1].includes("685.50"), `${lines.length - 1} fila(s)`, "CSV descargado"];
    });
    await w.close();
  }
}

await import("./ui.mjs");
process.exit((await finish()) ? 1 : 0);
