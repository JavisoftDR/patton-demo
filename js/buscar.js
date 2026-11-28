/* Patton — búsqueda y filtros del lado del cliente sobre catalogo.json
 * - Cabecera: sugerencias mientras se escribe (.buscador).
 * - Página /buscar: resultados para ?q= (#resultados-busqueda).
 * - Filtros por marca, color y talle (#filtros) en categorías y búsqueda; se guardan en la URL.
 * Funciona igual en el server y en la demo estática.
 */
(() => {
    const raiz = document.documentElement.dataset.base || '';
    let indice = null;

    const normalizar = (s) => (s || '').toString().toLowerCase()
        .normalize('NFD').replace(/[̀-ͯ]/g, '');

    const cargar = () => indice || (indice = fetch(raiz + '/catalogo.json')
        .then((r) => r.json())
        .then((items) => items.map((p) => ({ ...p, t: normalizar([p.n, p.b, p.c, p.k].join(' ')) }))));

    // Todas las palabras tienen que aparecer; puntúa más si aparecen en el nombre.
    const buscar = (items, q) => {
        const palabras = normalizar(q).split(/\s+/).filter((w) => w.length > 0);
        if (!palabras.length) return [];
        return items
            .filter((p) => palabras.every((w) => p.t.includes(w)))
            .map((p) => {
                const nombre = normalizar(p.n);
                let puntos = palabras.filter((w) => nombre.includes(w)).length * 10;
                if (nombre.startsWith(palabras[0])) puntos += 5;
                if (p.i) puntos += 1;
                return { p, puntos };
            })
            .sort((a, b) => b.puntos - a.puntos || a.p.n.localeCompare(b.p.n))
            .map((r) => r.p);
    };

    const esc = (s) => (s || '').toString().replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // Lo usa también presupuesto.js (se carga después).
    window.Patton = { cargar, buscar, esc };

    const tarjetas = (items) => '<div class="grilla">' + items.map((p) =>
        '<a href="' + esc(p.u) + '" class="tarjeta"><div class="tarjeta__img">' +
        (p.i ? '<img src="' + esc(p.i) + '" alt="' + esc(p.n) + '" loading="lazy">' : '<span class="tarjeta__sinimg">Sin foto</span>') +
        '</div><div class="tarjeta__cuerpo"><h3 class="tarjeta__nombre">' + esc(p.n) + '</h3>' +
        '<span class="tarjeta__precio' + (p.q ? '' : ' consultar') + '">' + esc(p.p) + '</span></div></a>'
    ).join('') + '</div>';

    // ---------------- Cabecera: sugerencias
    document.querySelectorAll('.buscador').forEach((form) => {
        const input = form.querySelector('input[name=q]');
        const lista = form.querySelector('.buscador__sugerencias');
        let activo = -1;

        const cerrar = () => { lista.hidden = true; activo = -1; input.setAttribute('aria-expanded', 'false'); };
        const marcar = (i) => {
            [...lista.querySelectorAll('a')].forEach((a, k) => a.classList.toggle('activo', k === i));
            activo = i;
        };

        input.addEventListener('focus', cargar, { once: true });
        input.addEventListener('input', async () => {
            const q = input.value.trim();
            if (q.length < 2) return cerrar();
            const res = buscar(await cargar(), q);
            if (input.value.trim() !== q) return; // llegó otra tecla mientras tanto
            if (!res.length) {
                lista.innerHTML = '<li class="buscador__vacio">Sin resultados para «' + esc(q) + '»</li>';
            } else {
                lista.innerHTML = res.slice(0, 6).map((p) =>
                    '<li><a href="' + esc(p.u) + '">' +
                    (p.i ? '<img src="' + esc(p.i) + '" alt="" loading="lazy">' : '<span class="buscador__sinimg"></span>') +
                    '<span><strong>' + esc(p.n) + '</strong><small>' + esc(p.p) + '</small></span></a></li>'
                ).join('') +
                (res.length > 6 ? '<li class="buscador__todos"><a href="' + esc(form.action) + '?q=' + encodeURIComponent(q) + '">Ver los ' + res.length + ' resultados</a></li>' : '');
            }
            lista.hidden = false;
            input.setAttribute('aria-expanded', 'true');
            activo = -1;
        });
        input.addEventListener('keydown', (e) => {
            const items = [...lista.querySelectorAll('a')];
            if (lista.hidden || !items.length) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); marcar(Math.min(activo + 1, items.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(Math.max(activo - 1, 0)); }
            else if (e.key === 'Enter' && activo >= 0) { e.preventDefault(); location.href = items[activo].href; }
            else if (e.key === 'Escape') { cerrar(); }
        });
        document.addEventListener('click', (e) => { if (!form.contains(e.target)) cerrar(); });
        form.addEventListener('submit', (e) => { if (!input.value.trim()) e.preventDefault(); });
    });

    // ---------------- Filtros (marca, color, talle)
    const ORDEN_TALLES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL', 'XXXXXL'];
    const ordenTalle = (t) => {
        const i = ORDEN_TALLES.indexOf(String(t).toUpperCase());
        return i >= 0 ? i : (isNaN(t) ? 1000 : 100 + Number(t));
    };
    const CAMPOS = [
        { param: 'marca', etiqueta: 'Marca', valores: (p) => (p.b ? [p.b] : []), orden: (a, b) => b.n - a.n || a.v.localeCompare(b.v) },
        { param: 'color', etiqueta: 'Color', valores: (p) => p.co || [], orden: (a, b) => a.v.localeCompare(b.v) },
        { param: 'talle', etiqueta: 'Talle', valores: (p) => p.ta || [], orden: (a, b) => ordenTalle(a.v) - ordenTalle(b.v) },
    ];

    /**
     * Arma la barra de filtros sobre un conjunto de productos (pool).
     * alCambiar(filtrados, hayFiltros) se llama al inicio y en cada cambio.
     */
    const montarFiltros = (barra, pool, alCambiar) => {
        const params = new URLSearchParams(location.search);
        const estado = Object.fromEntries(CAMPOS.map((c) => [c.param, params.get(c.param) || '']));

        const cuenta = (campo, items) => {
            const m = new Map();
            items.forEach((p) => new Set(campo.valores(p)).forEach((v) => m.set(v, (m.get(v) || 0) + 1)));
            return [...m].map(([v, n]) => ({ v, n })).sort(campo.orden);
        };
        const cumple = (p, excepto) => CAMPOS.every((c) => c.param === excepto || !estado[c.param] || c.valores(p).includes(estado[c.param]));

        const pintar = () => {
            const filtrados = pool.filter((p) => cumple(p));
            const hay = CAMPOS.some((c) => estado[c.param]);
            barra.innerHTML = CAMPOS.map((c) => {
                // Las opciones de cada filtro respetan los otros filtros elegidos.
                const opciones = cuenta(c, pool.filter((p) => cumple(p, c.param)));
                if (opciones.length < 2 && !estado[c.param]) return ''; // con una sola opción no filtra nada
                return '<label class="filtro"><span>' + c.etiqueta + '</span><select data-param="' + c.param + '">' +
                    '<option value="">Todos</option>' +
                    opciones.map((o) => '<option value="' + esc(o.v) + '"' + (o.v === estado[c.param] ? ' selected' : '') + '>' + esc(o.v) + ' (' + o.n + ')</option>').join('') +
                    '</select></label>';
            }).join('') +
                (hay ? '<span class="filtros__resumen">' + filtrados.length + ' de ' + pool.length + ' productos</span><button type="button" class="filtros__limpiar">Limpiar filtros</button>' : '');
            barra.hidden = !barra.querySelector('select');
            alCambiar(filtrados, hay);
        };

        barra.addEventListener('change', (e) => {
            const sel = e.target.closest('select');
            if (!sel) return;
            estado[sel.dataset.param] = sel.value;
            const u = new URL(location.href);
            CAMPOS.forEach((c) => estado[c.param] ? u.searchParams.set(c.param, estado[c.param]) : u.searchParams.delete(c.param));
            history.replaceState(null, '', u);
            pintar();
        });
        barra.addEventListener('click', (e) => {
            if (!e.target.closest('.filtros__limpiar')) return;
            CAMPOS.forEach((c) => { estado[c.param] = ''; });
            const u = new URL(location.href);
            CAMPOS.forEach((c) => u.searchParams.delete(c.param));
            history.replaceState(null, '', u);
            pintar();
        });
        pintar();
    };

    // Página de categoría: sin filtros se ve la grilla del server (paginada); con filtros, la filtrada.
    const barraCategoria = document.querySelector('#filtros[data-categoria]');
    if (barraCategoria) {
        const servidor = document.getElementById('grilla-servidor');
        const filtrada = document.getElementById('grilla-filtrada');
        cargar().then((items) => {
            const pool = items.filter((p) => (p.s || []).includes(barraCategoria.dataset.categoria));
            montarFiltros(barraCategoria, pool, (filtrados, hay) => {
                servidor.hidden = hay;
                filtrada.hidden = !hay;
                if (hay) {
                    filtrada.innerHTML = filtrados.length ? tarjetas(filtrados)
                        : '<p class="vacio">No hay productos con esa combinación de filtros.</p>';
                }
            });
        });
    }

    // ---------------- Página de resultados
    const contenedor = document.getElementById('resultados-busqueda');
    if (contenedor) {
        const q = new URLSearchParams(location.search).get('q') || '';
        const titulo = document.getElementById('titulo-busqueda');
        document.querySelectorAll('.buscador input[name=q]').forEach((i) => { i.value = q; });
        if (!q.trim()) {
            titulo.textContent = 'Buscar productos';
            contenedor.innerHTML = '<p class="vacio">Escribí lo que buscás en el buscador de arriba: un producto, una marca o un código.</p>';
            return;
        }
        document.title = 'Buscar «' + q + '» · Patton';
        cargar().then((items) => {
            const res = buscar(items, q);
            titulo.innerHTML = 'Resultados para «' + esc(q) + '» <small>' + res.length + ' productos</small>';
            if (!res.length) {
                contenedor.innerHTML = '<p class="vacio">No encontramos productos para «' + esc(q) + '». Probá con otra palabra, una marca o mirá las categorías del menú.</p>';
                return;
            }
            const barra = document.getElementById('filtros');
            montarFiltros(barra, res, (filtrados) => {
                contenedor.innerHTML = filtrados.length ? tarjetas(filtrados)
                    : '<p class="vacio">No hay resultados con esa combinación de filtros.</p>';
            });
        });
    }
})();
