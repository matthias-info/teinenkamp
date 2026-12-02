// Loads jsPDF and jspdf-autotable on first use (classic UMD scripts from jsDelivr).

const PDF_LIBS = [
  "https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js",               // sets window.jspdf
  "https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.9/dist/jspdf.plugin.autotable.js", // sets window.autoTable
];

let loading = null;

const loadScript = src => new Promise((resolve, reject) => {
  const script = document.createElement("script");
  script.src = src;
  script.onload = resolve;
  script.onerror = () => reject(new Error(src));
  document.head.appendChild(script);
});

/** Resolves once both libraries are available; a failed attempt can be retried. */
export function loadPdfLibs() {
  if (window.jspdf?.jsPDF && typeof window.autoTable === "function") return Promise.resolve();
  if (!loading) {
    loading = PDF_LIBS
      .reduce((chain, src) => chain.then(() => loadScript(src)), Promise.resolve())
      .catch(error => { loading = null; throw error; });
  }
  return loading;
}
