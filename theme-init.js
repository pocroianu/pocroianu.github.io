(function () {
  var root = document.documentElement, saved = null;
  root.classList.add("js");
  try { saved = localStorage.getItem("theme"); } catch (e) {}
  var light = window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches;
  root.setAttribute("data-theme", saved === "light" || saved === "dark" ? saved : (light ? "light" : "dark"));
})();
