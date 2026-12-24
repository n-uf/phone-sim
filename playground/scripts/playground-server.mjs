// What the 3D scripts share: the playground's Vite dev server, on a free port or one that runs already, a Chromium, and
// how each engine is started.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export async function startPlayground(url) {
  if (url != null) return { url: url.replace(/\/$/, ""), stop: async () => {} };
  const { createServer } = await import("vite");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const server = await createServer({ root, configFile: resolve(root, "vite.config.ts"), logLevel: "error", server: { port: 0, strictPort: false, host: "127.0.0.1" } });
  await server.listen();
  return { url: `http://127.0.0.1:${server.httpServer.address().port}`, stop: () => server.close() };
}

/**
 * What an engine is launched with, so that it draws in 3D; `chromium` are a script's own options for that one. Firefox
 * tries the machine's drawing first, and now and then takes one without a graphics card for one that can't: it may not
 * say no here.
 */
export const startOptions = (engine, chromium = {}) => ({ chromium, firefox: { firefoxUserPrefs: { "webgl.force-enabled": true } } })[engine] ?? {};

/** The newest headless Chromium in a Mac's Playwright cache, or `undefined` for the one Playwright itself looks for. */
export function findChromium() {
  if (process.env.PHONE_SIM_SPEC_CHROMIUM) return process.env.PHONE_SIM_SPEC_CHROMIUM;
  const cache = resolve(homedir(), "Library/Caches/ms-playwright");
  if (process.env.PW || !existsSync(cache)) return undefined;
  return readdirSync(cache)
    .filter((name) => name.startsWith("chromium_headless_shell-"))
    .sort((a, b) => Number(b.split("-").pop()) - Number(a.split("-").pop()))
    .flatMap((name) => ["arm64", "x64"].map((cpu) => resolve(cache, name, `chrome-headless-shell-mac-${cpu}/chrome-headless-shell`)))
    .find((path) => existsSync(path));
}
