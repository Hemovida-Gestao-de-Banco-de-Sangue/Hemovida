(() => {
  const salvo = localStorage.getItem("hemovida_tema");
  const prefereEscuro = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const tema: "dark" | "light" =
    salvo === "dark" || salvo === "light" ? salvo : prefereEscuro ? "dark" : "light";

  document.documentElement.setAttribute("data-theme", tema);
})();
