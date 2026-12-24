// The fields of the keyboard page's demo: what each is in the markup decides its keys. Tested by scripts/demo-keyboard.test.mjs.

/** @typedef {{ readonly id: string, readonly label: string, readonly tag: "input" | "textarea", readonly given: Readonly<Record<string, string>> }} Field */

/** @type {readonly Field[]} */
export const FIELDS = Object.freeze([
  { id: "name", label: "Name", tag: "input", given: { type: "text", enterkeyhint: "next" } },
  { id: "email", label: "Email", tag: "input", given: { type: "email", enterkeyhint: "next" } },
  { id: "seats", label: "Seats", tag: "input", given: { inputmode: "numeric", enterkeyhint: "next" } },
  { id: "note", label: "Note", tag: "textarea", given: { rows: "2" } },
]);

/** The markup of a field, as one writes it. @param {Field} field */
export function fieldSnippet({ id, tag, given }) {
  const attributes = Object.entries({ name: id, ...given }).map(([name, value]) => `${name}="${value}"`);
  return `<${tag} ${attributes.join(" ")}>${tag === "textarea" ? "</textarea>" : ""}`;
}

/** The line that makes the keyboard. @param {boolean} pushes */
export const keyboardSnippet = (pushes) => `attachKeyboard(phone${pushes ? "" : ', { push: "none" }'}).watch(form);`;
