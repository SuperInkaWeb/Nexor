// Envía los eventos de la simulación a la página que contiene el canvas de Unity.
// La página los escucha con: window.addEventListener("simulacion-unity", (ev) => JSON.parse(ev.detail))
mergeInto(LibraryManager.library, {
  SimEnviarEvento: function (ptr) {
    var json = UTF8ToString(ptr);
    try {
      window.dispatchEvent(new CustomEvent("simulacion-unity", { detail: json }));
    } catch (e) {
      console.log("[simulacion-unity]", json);
    }
  },
});
