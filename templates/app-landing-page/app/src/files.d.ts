/** A font file, as the bundler gives it. */
declare module "*.ttf" {
  const file: number;
  export default file;
}
