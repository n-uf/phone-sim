// Astro components are compiled by Astro's Vite plugin in the tests; to TypeScript they are opaque.
declare module "*.astro" {
  const Component: unknown;
  export default Component;
}
