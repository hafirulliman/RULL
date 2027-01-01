import "./lib/zod-config";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { playIntro } from "./lib/intro";
import { disablePinchZoom } from "./lib/noZoom";
import "./styles/index.css";

disablePinchZoom();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

playIntro();
