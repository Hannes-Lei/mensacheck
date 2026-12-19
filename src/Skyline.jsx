import React from "react";

// ============================================================================
// Leipziger Skyline ganz dezent im Kopfbereich (Hannes, 19.12.)
// Von links: Häuser, Hauptbahnhof, Gewandhaus, Völkerschlachtdenkmal,
// Neues Rathaus, Uniriese (City-Hochhaus), Paulinum, Häuser.
// Hellgrau im hellen Design, dunkelgrau im dunklen (Farbe = Tinte, sehr blass).
// ============================================================================
export default function Skyline() {
  return (
    <svg
      viewBox="0 0 400 64" preserveAspectRatio="xMidYMax slice" aria-hidden="true"
      style={{ position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", height: 74, pointerEvents: "none", opacity: 0.075 }}
    >
      <g fill="var(--ink)">
        {/* Häuser links */}
        <path d="M0 64V52h9v-6h8v18zM18 64V48l7-6 7 6v16zM33 64V55h8v9z" />
        {/* Hauptbahnhof (Bogenhalle) */}
        <path d="M42 64V44c14-10 38-10 52 0v20zM50 44v-6h6v6zM80 44v-6h6v6z" />
        <path d="M95 64V54h7v10zM103 64V47l7-6 7 6v17z" />
        {/* Gewandhaus */}
        <path d="M119 64V40h30v24zM116 40h36v-3h-36z" />
        <path d="M152 64V52l7-6 7 6v12zM167 64V55h10v9z" />
        {/* Völkerschlachtdenkmal */}
        <path d="M178 64l5-15h50l5 15z M190 49l3-12c4-10 11-15 15-15s11 5 15 15l3 12z M206 22h4v-6h-4z" />
        <path d="M240 64V53l7-6 7 6v11zM255 64V56h6v8z" />
        {/* Neues Rathaus */}
        <path d="M262 64V30h12v34z M264 30l4-13 4 13z M267.5 17h1V8h-1z M257 64V44h5v20zM274 64V44h7v20z" />
        <path d="M282 64V51h12v13z" />
        {/* Uniriese */}
        <path d="M297 64V12c6-6 14-7 21-3v55z" />
        {/* Paulinum */}
        <path d="M321 64V38l16-18 16 18v26z" />
        {/* Häuser rechts */}
        <path d="M355 64V48l7-6 7 6v16zM370 64V54h10v10zM381 64V45l7-6 7 6v19zM396 64V54h4v10z" />
      </g>
    </svg>
  );
}
