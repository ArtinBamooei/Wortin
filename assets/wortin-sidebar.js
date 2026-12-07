"use strict";

document.addEventListener("click", event => {
  const button = event.target.closest("[data-wortin-toggle]");
  if (!button) return;

  const targetId = button.getAttribute("aria-controls");
  const submenu = targetId ? document.getElementById(targetId) : null;
  if (!submenu) return;

  const expanded = button.getAttribute("aria-expanded") !== "true";
  button.setAttribute("aria-expanded", String(expanded));
  button.classList.toggle("is-open", expanded);
  submenu.hidden = !expanded;
});
