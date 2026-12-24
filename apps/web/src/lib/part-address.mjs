// `import address from "virtual:phone-3d-address"`: where the 3D part's own file is, as the build names it. The build makes
// the address from the script's own, so it is always one of this site.
import { fileURLToPath } from "node:url";

const ID = "virtual:phone-3d-address";
const PART = fileURLToPath(new URL("../stage/parts/phone-3d.ts", import.meta.url));

/** @returns {import("vite").Plugin} */
export function partAddress() {
  let serves = false;
  return {
    name: "part-address",
    configResolved(config) {
      serves = config.command === "serve";
    },
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    load(id) {
      if (id !== `\0${ID}`) return undefined;
      if (serves) return `export default new URL("/src/stage/parts/phone-3d.ts", import.meta.url).href;`;
      const file = this.emitFile({ type: "chunk", id: PART, name: "phone-3d" });
      return `export default import.meta.ROLLUP_FILE_URL_${file};`;
    },
  };
}
