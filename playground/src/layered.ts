// Red control: the library's CSS inside a cascade layer, under the same Preflight, loses its border.
import css from "@n-uf/phone-sim/styles.css?raw";
import "./tailwind.css";
import "@n-uf/phone-sim/element/register";

const style = document.createElement("style");
style.textContent = `@layer phone-sim {\n${css}\n}`;
document.head.prepend(style);
