// One WebGL2 context for every 3D phone of the document, drawing off screen; each phone copies its picture onto its own
// canvas. Browsers allow about sixteen contexts.
import { STRIDE, type MeshData } from "./mesh.js";
import { FRAGMENT, VERTEX } from "./shader.js";

/** Uniforms by name: a float, a vector, or a 3 × 3 matrix row by row. */
export type Uniforms = Readonly<Record<string, number | readonly number[]>>;

/** One phone's share of the context. After the context was lost it holds nothing: upload and paint again. */
export interface Body {
  /** Whether the browser has taken the context away. */
  readonly lost: boolean;
  upload(mesh: MeshData): void;
  /** The mark on the back: its opacity is what is read. */
  paint(mark: HTMLCanvasElement): void;
  /**
   * Draws onto `target`'s canvas, at its size: `all` for the whole picture, and for each part, in the mesh's order, what
   * differs. Parts left out at the end aren't drawn; one with `halo` is light, and isn't drawn at 0.
   */
  draw(all: Uniforms, parts: readonly Uniforms[], target: CanvasRenderingContext2D): void;
  free(): void;
}

/** How many numbers each of the vertex shader's inputs takes, by location. */
const INPUTS = [3, 3, 2, 1];

let join: ((onChange: () => void) => Body) | null = null;

/** Opens the shared context, or leaves `join` at `null` without WebGL2. */
function open(): void {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2");
  if (gl === null) return;
  const members = new Set<() => void>();
  /** Without a torch, and with one: made when the first is lit. */
  let programs: (WebGLProgram | undefined)[] = [];
  let program: WebGLProgram;

  const use = (lit: 0 | 1): void => {
    if (!programs[lit]) {
      const made = (programs[lit] = gl.createProgram());
      [VERTEX, FRAGMENT.replace(/@([^@]*)@/g, lit ? "$1" : "")].forEach((source, i) => {
        const shader = gl.createShader(gl.VERTEX_SHADER - i) as WebGLShader; // the fragment shader's number is the one below
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(made, shader);
      });
      gl.linkProgram(made);
    }
    gl.useProgram((program = programs[lit] as WebGLProgram));
  };
  const setUp = (): boolean => {
    programs = [];
    use(0);
    gl.enable(gl.DEPTH_TEST);
    return gl.getProgramParameter(program, gl.LINK_STATUS) as boolean;
  };
  if (!setUp()) return;

  const set = (uniforms: Uniforms): void => {
    for (const [name, value] of Object.entries(uniforms)) {
      const at = gl.getUniformLocation(program, name);
      if (typeof value === "number") gl.uniform1f(at, value);
      else if (value.length === 9) gl.uniformMatrix3fv(at, true, value);
      else gl[`uniform${value.length as 2 | 3 | 4}fv`](at, value);
    }
  };
  const tell = (): void => members.forEach((run) => run());
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault(); // the browser gives the context back only when asked this way
    tell();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    setUp();
    tell();
  });

  join = (onChange) => {
    let vertices: WebGLBuffer | null = null;
    let indices: WebGLBuffer | null = null;
    let mark: WebGLTexture | null = null;
    let parts: MeshData["parts"] = [];
    const mine = (): void => {
      gl.bindBuffer(gl.ARRAY_BUFFER, (vertices ??= gl.createBuffer()));
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, (indices ??= gl.createBuffer()));
      gl.bindTexture(gl.TEXTURE_2D, (mark ??= gl.createTexture()));
      let offset = 0;
      INPUTS.forEach((size, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset);
        offset += size * 4;
      });
    };
    const changed = (): void => {
      vertices = indices = mark = null; // they died with the context
      onChange();
    };
    members.add(changed);
    return {
      get lost() {
        return gl.isContextLost();
      },
      upload(mesh) {
        mine();
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW);
        parts = mesh.parts;
      },
      paint(source) {
        mine();
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.generateMipmap(gl.TEXTURE_2D);
      },
      draw(all, turns, target) {
        const { width, height } = target.canvas;
        // The shared canvas only grows, so phones of different sizes don't resize it in turn.
        if (canvas.width < width) canvas.width = width;
        if (canvas.height < height) canvas.height = height;
        mine();
        gl.viewport(0, 0, width, height);
        gl.depthMask(true); // or the depth isn't cleared
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        use((all.torch as readonly number[])[0] > 0 ? 1 : 0);
        set(all);
        turns.forEach((uniforms, i) => {
          if (uniforms.halo === 0) return;
          set(uniforms);
          // Light is laid over what is there and hides nothing; the solid parts are drawn before it.
          const light = "halo" in uniforms;
          gl[light ? "enable" : "disable"](gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(!light);
          gl.drawElements(gl.TRIANGLES, parts[i][1], gl.UNSIGNED_INT, parts[i][0] * 4);
        });
        target.globalCompositeOperation = "copy";
        target.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
      },
      free() {
        members.delete(changed);
        gl.deleteBuffer(vertices);
        gl.deleteBuffer(indices);
        gl.deleteTexture(mark);
        if (members.size > 0) return;
        // The last phone takes the context with it.
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        join = null;
      },
    };
  };
}

/** A share of the context for one phone, or `null` without WebGL2. `onChange` runs when it is lost and when it is back. */
export function joinRenderer(onChange: () => void): Body | null {
  if (join === null) open();
  return (join as ((run: () => void) => Body) | null)?.(onChange) ?? null;
}
