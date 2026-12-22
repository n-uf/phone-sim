import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Framework tests run against the built package: fail early, with the fix, when it is missing. */
export default function requireDist(): void {
  const index = fileURLToPath(new URL("../../dist/index.js", import.meta.url));
  if (!existsSync(index)) throw new Error("dist/ is missing: run `pnpm build` first.");
}
