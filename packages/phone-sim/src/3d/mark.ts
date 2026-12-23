// The mark on the phone's back: text or a picture, drawn once onto a small canvas whose opacity the shader reads.

/** Text, or a picture whose opaque parts are the mark. An image that is still loading appears when it has loaded. */
export type PhoneMark = string | HTMLImageElement | HTMLCanvasElement | ImageBitmap;

const WIDTH = 1024;
const HEIGHT = 512;
/** The widest and the tallest a mark gets. */
const ACROSS = 940;
const ALONG = 420;

export function drawMark(canvas: HTMLCanvasElement, mark: PhoneMark | null | undefined): void {
  canvas.width = WIDTH; // also clears it
  canvas.height = HEIGHT;
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  if (typeof mark === "string") {
    const font = (size: number): string => `600 ${size}px ui-sans-serif, system-ui, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = font(190);
    c.font = font(Math.min(190, (190 * ACROSS) / c.measureText(mark).width));
    c.fillText(mark, WIDTH / 2, HEIGHT / 2);
  } else if (mark != null) {
    const [w, h] = "naturalWidth" in mark ? [mark.naturalWidth, mark.naturalHeight] : [mark.width, mark.height];
    const k = Math.min(ACROSS / w, ALONG / h);
    if (w > 0 && h > 0) c.drawImage(mark, (WIDTH - w * k) / 2, (HEIGHT - h * k) / 2, w * k, h * k);
  }
}
