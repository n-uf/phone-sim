// The colours of code on the site, for both themes: the steps of the site's own hue instead of a rainbow. Keywords carry
// the accent, strings a quieter step, names and punctuation the ink. They are custom properties, so code follows the
// finish picked on the phone like everything else (./rooms.mjs); the page's theme picks one of the two in
// src/styles/site.css.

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

export const CODE_THEMES = {
  light: theme({ name: "site-light", type: "light", ground: "#ffffff", ink: "var(--deep)", keyword: "var(--strong)", string: "var(--line)", comment: "var(--comment-light)" }),
  dark: theme({ name: "site-dark", type: "dark", ground: "var(--panel)", ink: "var(--tint)", keyword: "var(--vivid)", string: "var(--soft)", comment: "var(--comment-dark)" }),
};
