/* global window, document, localStorage */
(function () {
  var salvo = localStorage.getItem("hemovida_tema");
  var prefereEscuro = window.matchMedia("(prefers-color-scheme: dark)").matches;
  var tema = salvo === "dark" || salvo === "light" ? salvo : prefereEscuro ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", tema);
})();
