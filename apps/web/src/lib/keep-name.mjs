// The name "phone-sim" never breaks after its hyphen. Every page passes through here once it is made (src/middleware.ts), so
// no text has to think of it. The hyphen stays the plain one, for whoever copies the name or looks for it.

/** What has no running text: it goes through as it is. An island too, since its framework compares what it finds. */
const WHOLE = "script|style|title|textarea|pre|code|svg|astro-island";
const PARTS = new RegExp(`<(${WHOLE})\\b[\\s\\S]*?</\\1>|<!--[\\s\\S]*?-->|<(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+`, "gi");
/** The name alone: no address, no file, and not the package's `@n-uf/phone-sim`. */
const NAME = /(?<![\w@/.-])phone-sim(?![\w/-]|\.\w)/g;

/** `<no-break>` is styled in src/styles/site.css; a tag of its own, so no rule for spans meets it. */
export const keepName = (/** @type {string} */ html) => html.replace(PARTS, (part) => (part.startsWith("<") ? part : part.replace(NAME, "<no-break>phone-sim</no-break>")));
