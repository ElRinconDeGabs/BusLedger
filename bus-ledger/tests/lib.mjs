import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

export const B = "http://localhost:3112";
export const OUT = "tests/evidencia";
export const PW = "Clave1234";
let ip = 0, seq = 0;
const stamp = Date.now();

export async function call(method, path, { cookie, body, form } = {}) {
  const res = await fetch(B + path, {
    method, redirect: "manual",
    headers: { "x-real-ip": `10.${(++ip >> 8) % 250}.${ip % 250}.7`, ...(cookie && { cookie }), ...(body && { "Content-Type": "application/json" }) },
    body: form ?? (body && JSON.stringify(body)),
  });
  const type = res.headers.get("content-type") ?? "";
  return {
    s: res.status, total: Number(res.headers.get("X-Total-Count")),
    d: type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()),
    type, c: res.headers.get("set-cookie")?.split(";")[0],
  };
}

const login = async (email) => (await call("POST", "/api/auth/login", { body: { email, password: PW } })).c;

// Cada escenario usa su propia empresa: los datos no se cruzan
export async function company(name) {
  const email = `admin${++seq}-${stamp}@test.local`;
  await call("POST", "/api/auth/register", { body: { name, email, password: PW } });
  const cookie = await login(email);
  const user = async (userName, role) => {
    const mail = `u${++seq}-${stamp}@test.local`;
    const r = await call("POST", "/api/admin/users", { cookie, body: { name: userName, email: mail, password: PW, role } });
    return { id: r.d.id, cookie: await login(mail) };
  };
  const busito = async (busName, userId) => (await call("POST", "/api/busitos", { cookie, body: { name: busName, userId } })).d.id;
  return { cookie, user, busito };
}

export const tx = (cookie, body) => call("POST", "/api/transactions", { cookie, body: { type: "GASTO", ...body } });
export const balance = async (cookie) => (await call("GET", "/api/dashboard/summary", { cookie })).d.totals.balance;
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpVlQAAAABJRU5ErkJggg==", "base64");
export const attach = (cookie, id) => {
  const form = new FormData();
  form.set("file", new Blob([PNG], { type: "image/png" }), "factura.png");
  return call("POST", `/api/transactions/${id}/attachment`, { cookie, form });
};

const results = [];
const pageErrors = [];

export async function step(scenario, profile, state, action, expected, run) {
  let ok = false, observed = "", evidence = "";
  try { [ok, observed, evidence = "API"] = await run(); }
  catch (e) { observed = String(e.message ?? e).split("\n").slice(0, 3).join(" "); }
  results.push({ scenario, profile, state, action, expected, observed: String(observed), evidence, ok });
  console.log(`${ok ? "OK   " : "FALLA"} ${scenario} [${profile}] ${action}${ok ? "" : ` -> ${observed}`}`);
}

let browser;
export async function open(cookie, width = 1280, height = width < 700 ? 844 : 900) {
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, isMobile: width < 700, locale: "es-PA", timezoneId: "America/Panama", acceptDownloads: true });
  const [name, ...value] = cookie.split("=");
  await context.addCookies([{ name, value: value.join("="), url: B }]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => pageErrors.push(`${width}px ${page.url()}: ${e.message}`));
  const go = async (path) => { await page.goto(B + path, { waitUntil: "networkidle" }); };
  const shot = async (name) => { await page.waitForTimeout(250); const file = `${OUT}/${name}.png`; await page.screenshot({ path: file, fullPage: true }); return file; };
  return { page, go, shot, dialog: page.getByRole("dialog"), close: () => context.close() };
}

export const visible = async (locator, timeout = 6000) => locator.first().waitFor({ state: "visible", timeout }).then(() => true, () => false);
export const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

export async function finish() {
  await step("General", "todos", "Toda la batería", "Revisar errores de JavaScript", "Ninguno", async () => [pageErrors.length === 0, pageErrors.join(" | ") || "Ninguno", "consola del navegador"]);
  await browser?.close();
  const cell = (v) => String(v).replace(/\|/g, "/").replace(/\n/g, " ");
  const failed = results.filter((r) => !r.ok).length;
  writeFileSync(`${OUT}/resultados.md`, `# Resultados (${new Date().toISOString()})\n\n${results.length - failed} de ${results.length} pasos correctos. Móvil = emulación de Chromium, no dispositivo físico.\n\n| Escenario | Perfil | Estado inicial | Acción | Esperado | Observado | Evidencia | Resultado |\n|---|---|---|---|---|---|---|---|\n${results.map((r) => `| ${[r.scenario, r.profile, r.state, r.action, r.expected, r.observed, r.evidence, r.ok ? "OK" : "FALLA"].map(cell).join(" | ")} |`).join("\n")}\n`);
  console.log(`\n${results.length} pasos, fallas: ${failed}`);
  return failed;
}
