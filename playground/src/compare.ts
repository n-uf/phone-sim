// The light frame and the 3D body of one phone, both from the front, to hold one against the other. Any attribute of
// <phone-sim> can be given in the address; `ground` is the page's colour.
import "@n-uf/phone-sim/styles.css";
import "@n-uf/phone-sim/3d.css";
import "@n-uf/phone-sim/element/register";
import { attachPhone3D } from "@n-uf/phone-sim/3d";

const given = { preset: "iphone-18-pro", finish: "burgundy", ...Object.fromEntries(new URLSearchParams(location.search)) } as Record<string, string>;
for (const phone of document.querySelectorAll("phone-sim")) {
  for (const [name, value] of Object.entries(given)) if (name !== "ground") phone.setAttribute(name, value);
}
if (given.ground !== undefined) document.documentElement.style.setProperty("--ground", given.ground);
const solid = document.getElementById("solid") as HTMLElement;
Object.assign(window, { body: attachPhone3D(solid, { pose: "front", turnable: false }) });
