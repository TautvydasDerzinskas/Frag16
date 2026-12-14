// The launcher's page (index.html): the game files, Who's playing? and Servers (Launcher.tsx).
import { createRoot } from "react-dom/client";
import "@/app/globals.scss";
import { Launcher } from "./Launcher";

createRoot(document.getElementById("root")!).render(
  <Launcher api={window.frag16} local={window.localStorage} session={window.sessionStorage} />,
);
