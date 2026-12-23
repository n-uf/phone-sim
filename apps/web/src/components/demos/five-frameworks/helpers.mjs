// Small pure helpers of the demo, apart from the DOM so node checks them.

/**
 * The tab a key moves to in a horizontal tab list, or `null` when the key is not a tab key.
 * @param {string} key @param {number} index @param {number} count
 * @returns {number | null}
 */
export function nextTabIndex(key, index, count) {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * What plain `querySelector` on the frame sees: the frame has no shadow root, so its children answer directly.
 * @param {{ querySelector(selector: string): { tagName: string } | null, shadowRoot: unknown }} frame
 * @returns {{ found: boolean, text: string }}
 */
export function lightDomReport(frame) {
  const probe = frame.querySelector("[data-demo-probe]");
  const shadow = frame.shadowRoot === null ? "null" : "present";
  if (probe === null) return { found: false, text: `querySelector found nothing. shadowRoot: ${shadow}` };
  return { found: true, text: `querySelector found <${probe.tagName.toLowerCase()} data-demo-probe>. shadowRoot: ${shadow}` };
}
