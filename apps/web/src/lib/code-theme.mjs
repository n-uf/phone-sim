// The colours of code on the site, for both themes: the steps of the site's own hue (./colour.mjs) instead of a rainbow.
// Keywords carry the accent, strings a quieter step, names and punctuation the ink. The page's theme picks one of the
// two in src/styles/site.css.
import { hex, SITE_COLOUR } from "./colour.mjs";

/** @param {{ name: string, type: "light" | "dark", ground: string, ink: string, keyword: string, string: string, comment: string }} colours */
const theme = ({ name, type, ground, ink, keyword, string, comment }) => ({
  name,
  type,
  colors: { "editor.background": ground, "editor.foreground": ink },
  settings: [
    { settings: { foreground: ink } },
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: comment } },
    { scope: ["string", "punctuation.definition.string", "constant.other.symbol"], settings: { foreground: string } },
    {
      scope: ["keyword", "storage", "constant.language", "constant.numeric", "keyword.other.unit", "entity.name.tag", "support.type.property-name.css", "variable.css"],
      settings: { foreground: keyword },
    },
    { scope: ["keyword.operator", "storage.type.function.arrow"], settings: { foreground: ink } },
  ],
});

export const CODE_COMMENT = { light: hex(0.54, 0.075, 12), dark: hex(0.68, 0.075, 12) };

export const CODE_THEMES = {
  light: theme({ name: "site-light", type: "light", ground: "#ffffff", ink: SITE_COLOUR.deep, keyword: SITE_COLOUR.strong, string: SITE_COLOUR.line, comment: CODE_COMMENT.light }),
  dark: theme({ name: "site-dark", type: "dark", ground: SITE_COLOUR.panel, ink: SITE_COLOUR.tint, keyword: SITE_COLOUR.vivid, string: SITE_COLOUR.soft, comment: CODE_COMMENT.dark }),
};
