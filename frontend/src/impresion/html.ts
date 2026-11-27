/**
 * Impresión con el diálogo del sistema: el ticket se arma como HTML de 58/80 mm en un
 * iframe oculto y se imprime. Sirve para cualquier impresora instalada (también térmicas
 * con driver) y para AirPrint en iPhone/iPad.
 */

import type { Ancho, Ticket } from "./ticket";

function escapar(t: string) {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function aHtml(ticket: Ticket, ancho: Ancho): string {
  const mm = ancho === 32 ? 58 : 80;
  const cuerpo = ticket
    .map((l) => {
      const estilo = [l.centro && "text-align:center", l.negrita && "font-weight:bold", l.grande && "font-size:2em;line-height:1.1"].filter(Boolean).join(";");
      return `<div${estilo ? ` style="${estilo}"` : ""}>${escapar(l.texto) || "&nbsp;"}</div>`;
    })
    .join("");
  // El tamaño de letra se calcula para que `ancho` caracteres llenen el papel (menos márgenes).
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ticket</title><style>
    @page { size: ${mm}mm auto; margin: 2mm; }
    html, body { margin: 0; }
    body { font-family: "Courier New", ui-monospace, monospace; font-size: calc((${mm}mm - 4mm) / ${ancho} / 0.6);
           white-space: pre; color: #000; width: ${mm - 4}mm; }
  </style></head><body>${cuerpo}</body></html>`;
}

export function imprimirHtml(html: string): Promise<void> {
  return new Promise((resolver, rechazar) => {
    const marco = document.createElement("iframe");
    marco.setAttribute("aria-hidden", "true");
    marco.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(marco);
    const doc = marco.contentDocument;
    if (!doc || !marco.contentWindow) {
      marco.remove();
      rechazar(new Error("El navegador no permitió preparar la impresión."));
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    // Pequeña espera para que el iframe termine de maquetar (Safari la necesita).
    setTimeout(() => {
      try {
        marco.contentWindow!.focus();
        marco.contentWindow!.print();
        resolver();
      } catch (e) {
        rechazar(e instanceof Error ? e : new Error("No se pudo imprimir"));
      } finally {
        setTimeout(() => marco.remove(), 1000);
      }
    }, 250);
  });
}
