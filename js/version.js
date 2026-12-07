// Muestra la versión de la app en la esquina inferior derecha (todas las páginas).
// Usa fetch directo y no api.js: /api/version es pública y si falla no debe redirigir a nada.
(async function mostrarVersion() {
  try {
    const r = await fetch('/api/version', { headers: { Accept: 'application/json' } });
    if (!r.ok) return;
    const { numero, commit } = await r.json();
    const marca = document.createElement('div');
    marca.className = 'version-app';
    marca.textContent = commit ? `v${numero} · ${commit}` : `v${numero}`;
    marca.title = 'Versión de Pedal Libre' + (commit ? ` (commit ${commit})` : '');
    document.body.appendChild(marca);
  } catch {
    // Sin conexión: simplemente no se muestra
  }
})();
