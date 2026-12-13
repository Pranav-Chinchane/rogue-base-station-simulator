/* =========================================================================
   utils.js — small, reusable helpers used across the app.
   Kept free of any simulation logic so it can be used by every module.
   ========================================================================= */

/* Shorthand for document.getElementById. */
function $(id) {
  return document.getElementById(id);
}

/* Current clock time as HH:MM:SS, for the event log. */
function nowTime() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
}

/* Clamp a number into [min, max]. Used later for signal and scores. */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/* Round to a fixed number of decimals and return a number (not a string). */
function round(value, decimals = 1) {
  const f = Math.pow(10, decimals);
  return Math.round(value * f) / f;
}
