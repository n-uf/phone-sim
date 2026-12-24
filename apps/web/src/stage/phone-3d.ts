// The library's 3D body with its stylesheet, in a file of its own: ./parts.ts loads it apart from everything else.
import css from "@n-uf/phone-sim/3d.css?inline";
import { addStyle } from "./style";

addStyle(css);

export { attachPhone3D } from "@n-uf/phone-sim/3d";
