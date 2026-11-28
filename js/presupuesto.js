/* Patton — lista de presupuesto para empresas.
 * La lista vive en localStorage, así se arma navegando el catálogo («Sumar al presupuesto»)
 * y se completa en /empresas. Funciona igual en el server y en la demo estática.
 */
(() => {
    const CLAVE = 'patton_presupuesto';
    const { cargar, buscar, esc } = window.Patton || {};

    const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || []; } catch { return []; } };
    const guardar = (lista) => { localStorage.setItem(CLAVE, JSON.stringify(lista)); actualizarContador(lista); };

    // Contador en el ítem «Empresas» del menú.
    const actualizarContador = (lista = leer()) => {
        document.querySelectorAll('[data-contador-presupuesto]').forEach((el) => {
            const n = lista.length;
            el.textContent = n;
            el.hidden = n === 0;
            el.setAttribute('aria-label', n + (n === 1 ? ' producto en tu presupuesto' : ' productos en tu presupuesto'));
        });
    };

    const agregar = (p) => {
        const lista = leer();
        const existente = lista.find((x) => x.id === p.id);
        if (existente) existente.cantidad = (Number(existente.cantidad) || 1) + 1;
        else lista.push({ id: p.id, n: p.n, u: p.u, i: p.i, cantidad: 1, talles: '' });
        guardar(lista);
        return lista;
    };

    // Aviso breve.
    const avisar = (html) => {
        let t = document.getElementById('aviso-flotante');
        if (!t) {
            t = document.createElement('div');
            t.id = 'aviso-flotante';
            t.className = 'aviso-flotante';
            t.setAttribute('role', 'status');
            document.body.appendChild(t);
        }
        t.innerHTML = html;
        t.classList.add('visible');
        clearTimeout(t._timer);
        t._timer = setTimeout(() => t.classList.remove('visible'), 4000);
    };

    // ---------------- Ficha de producto: «Sumar al presupuesto»
    document.querySelectorAll('[data-sumar-presupuesto]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const p = JSON.parse(btn.dataset.sumarPresupuesto);
            const lista = agregar(p);
            const item = lista.find((x) => x.id === p.id);
            avisar('<strong>Sumado al presupuesto</strong> (' + item.cantidad + ' u.) · <a href="' + esc(btn.dataset.destino) + '">Ver mi presupuesto ›</a>');
        });
    });

    actualizarContador();

    // ---------------- Página /empresas
    const form = document.getElementById('form-presupuesto');
    if (!form) return;

    const tabla = form.querySelector('.lista-presupuesto__tabla');
    const cuerpo = tabla.querySelector('tbody');
    const vacia = form.querySelector('.lista-presupuesto__vacia');
    const oculto = document.getElementById('items_json');

    // Si el server confirmó el envío, se vacía la lista.
    if (document.querySelector('[data-presupuesto-enviado]')) guardar([]);
    // Si volvió con errores de validación, se recupera lo que se había mandado.
    if (oculto.value) { try { const prev = JSON.parse(oculto.value); if (Array.isArray(prev) && prev.length) guardar(prev); } catch {} }

    const pintar = () => {
        const lista = leer();
        vacia.hidden = lista.length > 0;
        tabla.hidden = lista.length === 0;
        cuerpo.innerHTML = lista.map((p, k) =>
            '<tr data-k="' + k + '">' +
            '<td class="lp__producto">' + (p.i ? '<img src="' + esc(p.i) + '" alt="">' : '') +
            '<a href="' + esc(p.u) + '" target="_blank" rel="noopener">' + esc(p.n) + '</a></td>' +
            '<td><input type="number" min="1" max="100000" value="' + (Number(p.cantidad) || 1) + '" data-campo="cantidad" aria-label="Cantidad de ' + esc(p.n) + '"></td>' +
            '<td><input type="text" maxlength="200" value="' + esc(p.talles || '') + '" data-campo="talles" placeholder="Talles (ej.: 5 M, 3 L)" aria-label="Talles de ' + esc(p.n) + '"></td>' +
            '<td><button type="button" class="lp__quitar" aria-label="Quitar ' + esc(p.n) + '">×</button></td>' +
            '</tr>'
        ).join('');
    };

    cuerpo.addEventListener('input', (e) => {
        const tr = e.target.closest('tr');
        const campo = e.target.dataset.campo;
        if (!tr || !campo) return;
        const lista = leer();
        lista[tr.dataset.k][campo] = campo === 'cantidad' ? Math.max(1, parseInt(e.target.value, 10) || 1) : e.target.value;
        guardar(lista);
    });
    cuerpo.addEventListener('click', (e) => {
        if (!e.target.closest('.lp__quitar')) return;
        const lista = leer();
        lista.splice(e.target.closest('tr').dataset.k, 1);
        guardar(lista);
        pintar();
    });

    // Buscador para agregar productos desde el formulario.
    const input = document.getElementById('agregar-q');
    const sug = document.getElementById('agregar-sugerencias');
    let resultados = [];
    const cerrar = () => { sug.hidden = true; input.setAttribute('aria-expanded', 'false'); };
    input.addEventListener('focus', () => cargar && cargar(), { once: true });
    input.addEventListener('input', async () => {
        const q = input.value.trim();
        if (q.length < 2 || !cargar) return cerrar();
        resultados = buscar(await cargar(), q).slice(0, 6);
        if (input.value.trim() !== q) return;
        sug.innerHTML = resultados.length ? resultados.map((p, k) =>
            '<li><a href="#" data-k="' + k + '">' +
            (p.i ? '<img src="' + esc(p.i) + '" alt="">' : '<span class="buscador__sinimg"></span>') +
            '<span><strong>' + esc(p.n) + '</strong><small>Agregar al presupuesto</small></span></a></li>'
        ).join('') : '<li class="buscador__vacio">Sin resultados. Podés describirlo en el mensaje.</li>';
        sug.hidden = false;
        input.setAttribute('aria-expanded', 'true');
    });
    sug.addEventListener('click', (e) => {
        const a = e.target.closest('a[data-k]');
        if (!a) return;
        e.preventDefault();
        agregar(resultados[a.dataset.k]);
        pintar();
        input.value = '';
        cerrar();
        input.focus();
    });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); const a = sug.querySelector('a[data-k]'); if (a && !sug.hidden) a.click(); }
        if (e.key === 'Escape') cerrar();
    });
    document.addEventListener('click', (e) => { if (!input.parentNode.contains(e.target)) cerrar(); });

    // Arma el mailto del pedido (demo estática). Separado para poder probarlo sin abrir el cliente de mail.
    const armarMail = (form, lista) => {
        const f = new FormData(form);
        const linea = (k, t) => (f.get(k) ? t + ': ' + f.get(k) + '\n' : '');
        const cuerpoMail = 'Pedido de presupuesto desde la web de Patton\n\n' +
            linea('company', 'Empresa') + linea('cuit', 'CUIT') + linea('industry', 'Rubro') + linea('staff_size', 'Personas a equipar') +
            linea('city', 'Localidad') + linea('deadline', 'Plazo') + '\n' +
            linea('name', 'Contacto') + linea('email', 'Email') + linea('phone', 'Teléfono') + '\n' +
            (lista.length ? 'Productos:\n' + lista.map((p) => '- ' + p.cantidad + ' x ' + p.n + (p.talles ? ' (talles: ' + p.talles + ')' : '')).join('\n') + '\n\n' : '') +
            (f.get('message') ? 'Mensaje:\n' + f.get('message') + '\n' : '');
        return 'mailto:' + form.dataset.email + '?subject=' + encodeURIComponent('Pedido de presupuesto - ' + f.get('company')) +
            '&body=' + encodeURIComponent(cuerpoMail);
    };
    window.PattonPresupuesto = { armarMail, leer };

    // Envío: el server recibe la lista en items_json; en la demo estática se arma un email.
    form.addEventListener('submit', (e) => {
        const lista = leer();
        oculto.value = JSON.stringify(lista.map((p) => ({ id: p.id, cantidad: p.cantidad, talles: p.talles })));
        if (!form.hasAttribute('data-estatico')) return;

        e.preventDefault();
        const f = new FormData(form);
        const faltan = ['company', 'name', 'email', 'phone'].filter((k) => !String(f.get(k) || '').trim());
        if (faltan.length) {
            avisar('Completá los campos obligatorios (*) antes de enviar.');
            form.querySelector('[name="' + faltan[0] + '"]').focus();
            return;
        }
        location.href = armarMail(form, lista);
    });

    pintar();
})();
