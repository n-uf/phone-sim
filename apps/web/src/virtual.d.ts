declare module "virtual:library-sizes" {
  /** Bytes per part of the library, gzipped (src/lib/sizes.mjs). */
  export const sizes: Record<string, number>;
}

declare module "virtual:phone-3d-address" {
  const address: string;
  export default address;
}

declare namespace AstroBuiltinAttributes {
  interface AstroClientDirectives {
    /** src/lib/client-chosen.mjs */
    "client:chosen"?: boolean;
  }
}
