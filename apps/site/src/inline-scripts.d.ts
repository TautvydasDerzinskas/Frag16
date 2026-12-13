// Scripts bundled for inline use (build/inline-scripts.ts).
declare module "virtual:inline-script/*" {
  /** The script's code, for `<script is:inline set:html={code}></script>`. */
  const code: string;
  export default code;
}
