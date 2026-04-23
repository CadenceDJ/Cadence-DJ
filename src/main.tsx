import React from "react";
import ReactDOM from "react-dom/client";
import "./foundation.css";
import App from "./App";
import TrayApp from "./TrayApp";


// Suppress native browser context menu globally — custom context menus use React state
document.addEventListener("contextmenu", (e) => {
  e.preventDefault();
});

const mode = new URLSearchParams(window.location.search).get("mode");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {mode === "tray" ? <TrayApp /> : <App />}
  </React.StrictMode>
);
