import React from "react";
import ReactDOM from "react-dom/client";
import MensaCheck from "./MensaCheck.jsx";
import ErrorBoundary from "./ErrorBoundary.jsx";
import { registerServiceWorker } from "./Push.jsx";

registerServiceWorker();   // für Push-Nachrichten und damit die App auch ohne Netz öffnet

// Die App soll sich nicht zoomen lassen (Hannes, 18.12.) – nur der Sitzplan
// zoomt, und das macht er selbst. iPhone-Safari ignoriert „user-scalable=no“,
// darum hier zusätzlich: Zwei-Finger-Zoom abfangen.
// (Doppeltipp-Zoom verhindert „touch-action: manipulation“ in ui.jsx.)
{
  const meta = document.querySelector('meta[name="viewport"]');
  if (meta) meta.setAttribute("content", "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover");
  const stop = (e) => e.preventDefault();
  const opts = { passive: false };
  document.addEventListener("gesturestart", stop, opts);
  document.addEventListener("gesturechange", stop, opts);
  document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, opts);
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary full>
      <MensaCheck />
    </ErrorBoundary>
  </React.StrictMode>
);
