// Loads jsPDF and jspdf-autotable on first use (classic UMD scripts, bundled in assets/vendor/).
// The version is part of the file name; tools/update-libs.py keeps files and names up to date.

const PDF_LIBS = [
  "jspdf-4.2.1.min.js",             // sets window.jspdf
  "jspdf-autotable-5.0.9.min.js",   // sets window.autoTable
].map(file => new URL(`../../vendor/${file}`, import.meta.url).href);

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
