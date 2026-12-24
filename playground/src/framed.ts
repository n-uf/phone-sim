// The page in the phone of keyboard.html, in several shapes: `?view=form` scrolls, `talk` has a fixed line at its foot and
// doesn't, `inner` scrolls in a box. What it hears is kept in `window.heard` for the checks.
const query = new URLSearchParams(location.search);
const view = query.get("view") ?? "form";
const heard: string[] = [];
Object.assign(window, { heard });

const field = (id: string, label: string, attributes = ""): string => `<label>${label}<input id="${id}" name="${id}" ${attributes} /></label>`;
const LINKS = `<nav class="links"><a id="near" href="./framed.html?view=talk">A talk</a><a id="far" href="${query.get("far") ?? "https://example.com/far"}">Another site</a><a id="tab" target="_blank" href="https://example.com/tab">In a tab</a><a id="mail" href="mailto:someone@example.com">Mail</a></nav>`;
const VIEWS: Readonly<Record<string, () => string>> = {
  form: () => `<h1>Your order</h1><p>Every kind of field, and links that stay and leave.</p>
    <form id="form" action="#sent">${field("name", "Name")}${field("email", "Email", 'type="email"')}${field("pass", "Password", 'type="password"')}
      ${field("count", "Number", 'type="number" step="any"')}${field("tel", "Phone", 'type="tel"')}${field("code", "Code of three letters", 'maxlength="3" autocapitalize="characters"')}
      ${field("pin", "Pin", 'inputmode="numeric"')}${field("site", "Address", 'type="url"')}${field("find", "Search", 'type="search"')}${field("last", "The last one", 'enterkeyhint="done"')}<button id="send">Order</button></form>
    <label style="margin-top:12px">Note<textarea id="note"></textarea></label><label style="margin-top:12px">A long one<textarea id="long" style="height:760px"></textarea></label>
    <p style="margin:12px 0 5px">Rich text</p><div id="rich" contenteditable="true"></div>${LINKS}<x-pair id="pair"></x-pair>
    <button id="ask" type="button">A question</button><dialog id="dialog">${field("answer", "Your answer")}</dialog>
    ${field("still", "Read only", 'readonly value="fixed"')}${field("own", "Brings its own keys", 'inputmode="none"')}`,
  talk: () => `<div class="talk">${Array.from({ length: 24 }, (_, i) => `<p>${["Are you there?", "I am.", "The door is blue, second on the left.", "On my way"][i % 4]}</p>`).join("")}</div>
    <div class="bar"><input id="line" placeholder="Message" enterkeyhint="send" aria-label="Message" /></div>`,
  inner: () => `<h1>In a box</h1><p>Only the box scrolls.</p><div style="height:380px"></div><div class="box" id="box"><div class="fields">${Array.from({ length: 9 }, (_, i) => field(`f${i}`, `Field ${i + 1}`)).join("")}</div></div>`,
};
document.body.dataset.view = view;
document.documentElement.dataset.tone = query.get("tone") ?? "dark";
document.body.innerHTML = (VIEWS[view] ?? VIEWS.form)();

/** Two fields in a shadow root. */
customElements.define(
  "x-pair",
  class extends HTMLElement {
    connectedCallback(): void {
      this.attachShadow({ mode: "open" }).innerHTML = `<input id="one" aria-label="One" /><input id="two" type="number" aria-label="Two" />`;
    }
  },
);
document.getElementById("ask")?.addEventListener("click", () => (document.getElementById("dialog") as HTMLDialogElement).showModal());
document.getElementById("form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  heard.push(`submit ${(event as SubmitEvent).submitter?.id ?? "-"}`);
});
for (const type of ["keydown", "beforeinput", "input", "change", "keyup"]) {
  document.addEventListener(type, (event) => {
    const { key, code, keyCode, inputType, data } = event as KeyboardEvent & InputEvent;
    heard.push([type, ...(type.startsWith("key") ? [key, code, keyCode] : type === "change" ? [] : [inputType, data])].join(" "));
  });
}
for (const type of ["phone-sim-change", "phone-sim-shape", "phone-sim-keyboard"]) window.addEventListener(type, (event) => heard.push(`${type} ${JSON.stringify((event as CustomEvent).detail)}`));
