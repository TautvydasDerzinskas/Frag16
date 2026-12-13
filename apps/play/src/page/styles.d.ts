// Stylesheets the bundle imports (scripts/build.ts compiles them with Dart Sass): CSS Modules give their class names.
declare module "*.module.scss" {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
declare module "*.scss";
