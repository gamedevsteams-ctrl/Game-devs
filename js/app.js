// ===================================
// 0. POLYFILLS & COMPATIBILIDAD
// ===================================

if (typeof Object.assign !== 'function') {
    Object.defineProperty(Object, 'assign', {
        value: function assign(target, varArgs) {
            if (target === null || target === undefined) {
                throw new TypeError('Cannot convert undefined or null to object');
            }
            let to = Object(target);
            for (let index = 1; index < arguments.length; index++) {
                let nextSource = arguments[index];
                if (nextSource !== null && nextSource !== undefined) {
                    for (let nextKey in nextSource) {
                        if (Object.prototype.hasOwnProperty.call(nextSource, nextKey)) {
                            to[nextKey] = nextSource[nextKey];
                        }
                    }
                }
            }
            return to;
        }
    });
}

if (!Array.prototype.find) {
    Object.defineProperty(Array.prototype, 'find', {
        value: function(predicate) {
            if (this == null) throw TypeError('"this" is null or not defined');
            var O = Object(this);
            var len = parseFloat(O.length) || 0;
            if (len === 0) return undefined;
            var k = 0;
            while (k < len) {
                var kValue = O[k];
                if (predicate.call(this, kValue, k, O)) return kValue;
                k++;
            }
            return undefined;
        }
    });
}

const BROWSER_FEATURES = {
    hasIntersectionObserver: 'IntersectionObserver' in window,
    hasLocalStorage: (() => {
        try {
            const test = '__localStorage_test__';
            localStorage.setItem(test, test);
            localStorage.removeItem(test);
            return true;
        } catch (e) { return false; }
    })(),
    hasFetch: 'fetch' in window,
    hasPromise: typeof Promise !== 'undefined'
};

// ===================================
// 1. LOGGING & ESTADO
// ===================================

const Logger = {
    levels: { ERROR: 'error', WARN: 'warn', INFO: 'info', DEBUG: 'debug' },
    log(message, level = 'info', data = null) {
        const timestamp = new Date().toISOString();
        console.log(`[${timestamp}] [${level.toUpperCase()}] ${message}`, data || '');
    },
    error(message, error) { this.log(message, this.levels.ERROR, error); },
    warn(message, data) { this.log(message, this.levels.WARN, data); },
    info(message, data) { this.log(message, this.levels.INFO, data); }
};

let appData = null;
let selectedGame = null;
let appContainer = null; // Se asignará en init()

const APP_STATES = {
    LOADING: 'loading',
    LOADED: 'loaded',
    ERROR: 'error',
    MODAL_OPEN: 'modal_open'
};
let currentState = APP_STATES.LOADING;

function changeState(newState) {
    const previousState = currentState;
    currentState = newState;
    Logger.info(`Estado cambiado: ${previousState} → ${newState}`);
}

// ===================================
// 2. CARGA Y VALIDACIÓN DE DATOS
// ===================================

function isValidUrl(string) {
    if (!string) return false;
    // Permitir rutas relativas (comienzan con /, ./, ../ o no tienen protocolo)
    if (string.startsWith('/') || string.startsWith('./') || string.startsWith('../') || !string.includes('://')) {
        return true;
    }
    try {
        new URL(string);
        return true;
    } catch (_) {
        return false;
    }
}

function validateData(data) {
    const errors = [];
    if (!data.app) errors.push('Falta sección "app"');
    if (!data.about) errors.push('Falta sección "about"');
    if (!data.sociales) errors.push('Falta sección "sociales"');
    if (!data.games) errors.push('Falta sección "games"');

    if (data.app) {
        if (!data.app.nombre) errors.push('app.nombre es requerido');
        if (!data.app.descripcion) errors.push('app.descripcion es requerida');
    }
    if (data.about) {
        if (!data.about.titulo) errors.push('about.titulo es requerido');
        if (!data.about.descripcion) errors.push('about.descripcion es requerida');
        if (!Array.isArray(data.about.sociales)) errors.push('about.sociales debe ser un array');
    }
    if (Array.isArray(data.sociales)) {
        data.sociales.forEach((social, idx) => {
            if (!social.id) errors.push(`sociales[${idx}].id es requerido`);
            if (!social.nombre) errors.push(`sociales[${idx}].nombre es requerido`);
            if (!social.url || !isValidUrl(social.url)) errors.push(`sociales[${idx}].url es inválida`);
        });
    }
    if (Array.isArray(data.games)) {
        data.games.forEach((game, idx) => {
            if (!game.id) errors.push(`games[${idx}].id es requerido`);
            if (!game.nombre) errors.push(`games[${idx}].nombre es requerido`);
            if (!game.descripcion_corta) errors.push(`games[${idx}].descripcion_corta es requerida`);
            if (!game.descripcion_completa) errors.push(`games[${idx}].descripcion_completa es requerida`);
            if (!game.imagen || !isValidUrl(game.imagen)) errors.push(`games[${idx}].imagen es inválida o falta`);
            if (!Array.isArray(game.generos) || game.generos.length === 0) errors.push(`games[${idx}].generos debe ser un array no vacío`);
            if (!Array.isArray(game.plataformas) || game.plataformas.length === 0) errors.push(`games[${idx}].plataformas debe ser un array no vacío`);
            game.plataformas.forEach((plat, platIdx) => {
                if (!plat.nombre) errors.push(`games[${idx}].plataformas[${platIdx}].nombre es requerido`);
                if (!plat.url || !isValidUrl(plat.url)) errors.push(`games[${idx}].plataformas[${platIdx}].url es inválida`);
            });
            if (game.rating !== undefined && (typeof game.rating !== 'number' || game.rating < 0 || game.rating > 5)) {
                errors.push(`games[${idx}].rating debe estar entre 0 y 5`);
            }
        });
    } else {
        errors.push('games debe ser un array');
    }
    return { valid: errors.length === 0, errors };
}

function cacheData(data) {
    if (!BROWSER_FEATURES.hasLocalStorage) return;
    try {
        const cache = { data: data, timestamp: new Date().getTime() };
        localStorage.setItem('gamesCache', JSON.stringify(cache));
    } catch (e) { Logger.warn('No se puede guardar en caché', e); }
}

function getCachedData() {
    if (!BROWSER_FEATURES.hasLocalStorage) return null;
    try {
        const cached = localStorage.getItem('gamesCache');
        if (cached) {
            const cacheData = JSON.parse(cached);
            const cacheAge = new Date().getTime() - cacheData.timestamp;
            if (cacheAge < 60 * 60 * 1000) return cacheData.data;
        }
    } catch (e) { Logger.warn('Error al leer caché', e); }
    return null;
}

async function loadData() {
    try {
        let data = getCachedData();
        if (!data) {
            const response = await fetch('data/games.json');
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            data = await response.json();
            cacheData(data);
        }

        const validation = validateData(data);
        if (!validation.valid) {
            let errorMessage = 'Errores en el archivo de datos:\n\n' + validation.errors.map((e, i) => `${i + 1}. ${e}`).join('\n');
            throw new Error(errorMessage);
        }

        appData = data;
        return data;
    } catch (error) {
        Logger.error('Error al cargar datos', error);
        changeState(APP_STATES.ERROR);
        appContainer.innerHTML = `
            <div style="text-align: center; padding: 2rem; max-width: 600px; margin: 0 auto;">
                <h2>Error al cargar la aplicación</h2>
                <p>${error.message}</p>
                <details style="text-align: left; margin-top: 1rem;">
                    <summary>Detalles técnicos</summary>
                    <pre style="background: #f0f0f0; padding: 1rem; border-radius: 4px; overflow-x: auto;">${error.stack}</pre>
                </details>
            </div>
        `;
        return null;
    }
}

// ===================================
// 3. UTILIDADES DE RENDIMIENTO Y UX
// ===================================

function escapeHTML(text) {
    if (!text) return '';
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return text.replace(/[&<>"']/g, char => map[char]);
}

function crearElemento(etiqueta, clase = '', contenido = '') {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (typeof contenido === 'string') elemento.innerHTML = contenido;
    else if (typeof contenido === 'object') Object.assign(elemento, contenido);
    return elemento;
}

function formatearStars(rating) {
    if (!rating || rating < 0 || rating > 5) return '';
    const fullStars = Math.floor(rating);
    const hasHalfStar = rating % 1 >= 0.5;
    let stars = '⭐'.repeat(fullStars);
    if (hasHalfStar && fullStars < 5) stars += '✨';
    stars += '☆'.repeat(5 - Math.ceil(rating));
    return stars;
}

function crearTagsHTML(generos) {
    if (!generos || !Array.isArray(generos) || generos.length === 0) return '';
    return generos.map(genero => `<span class="tag">${escapeHTML(genero)}</span>`).join('');
}

function debounce(func, wait) {
    let timeout;
    return function(...args) {
        const later = () => { clearTimeout(timeout); func(...args); };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function setupLazyLoading() {
    if (!BROWSER_FEATURES.hasIntersectionObserver) return;
    const imageObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const img = entry.target;
                img.src = img.dataset.src;
                img.removeAttribute('data-src');
                imageObserver.unobserve(img);
            }
        });
    });
    document.querySelectorAll('img[data-src]').forEach(img => imageObserver.observe(img));
}

function setupAccessibility() {
    const closeButton = document.querySelector('.modal-close');
    if (closeButton) closeButton.setAttribute('aria-label', 'Cerrar modal');
    const modal = document.getElementById('modal');
    if (modal) {
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'modal-content');
    }
    document.querySelectorAll('.game-card').forEach(card => {
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
    });
}

function addStructuredData() {
    const schema = {
        "@context": "https://schema.org",
        "@type": "Organization",
        "name": appData.app.nombre,
        "description": appData.app.descripcion,
        "url": window.location.href,
        "sameAs": appData.sociales.map(s => s.url)
    };
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);
}

// ===================================
// 4. RENDERIZADO (OPTIMIZADO)
// ===================================

function renderHeader() {
    const header = crearElemento('header', '', `<div class="container"><div class="logo">${escapeHTML(appData.app.nombre)}</div></div>`);
    appContainer.appendChild(header);
}

function renderHero() {
    const hero = crearElemento('section', 'section hero', `<div class="container"><h1>Bienvenido a GameDevs</h1><p>${escapeHTML(appData.app.descripcion)}</p></div>`);
    appContainer.appendChild(hero);
}

function renderAbout() {
    const aboutSection = crearElemento('section', 'section about-section', '');
    aboutSection.id = 'section-about';
    const container = crearElemento('div', 'container');
    container.appendChild(crearElemento('h2', '', escapeHTML(appData.about.titulo)));
    container.appendChild(crearElemento('div', 'about-content', `<p class="about-text">${escapeHTML(appData.about.descripcion)}</p>`));
    
    const socialSection = crearElemento('div', 'social-section');
    socialSection.appendChild(crearElemento('h3', '', 'Síguenos'));
    const socialLinks = crearElemento('div', 'social-links');
    
    appData.sociales.filter(red => appData.about.sociales.includes(red.id)).forEach(red => {
        const link = crearElemento('a', 'social-link', `${red.icono || ''}<span class="social-link-text">${escapeHTML(red.nombre)}</span>`);
        link.href = red.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.title = `Visita nuestro ${red.nombre}`;
        socialLinks.appendChild(link);
    });
    socialSection.appendChild(socialLinks);
    container.appendChild(socialSection);
    aboutSection.appendChild(container);
    appContainer.appendChild(aboutSection);
}

function renderGameCard(game) {
    const card = crearElemento('div', 'card game-card', '');
    card.setAttribute('data-game-id', game.id);
    
    const img = document.createElement('img');
    img.className = 'card-image';
    img.alt = escapeHTML(game.nombre);
    img.dataset.src = game.imagen || 'https://via.placeholder.com/400x300?text=Sin+imagen';
    img.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"%3E%3Crect fill="%23f0f0f0" width="400" height="300"/%3E%3C/svg%3E';
    img.onerror = () => { img.src = 'https://via.placeholder.com/400x300?text=Imagen+no+disponible'; };
    card.appendChild(img);
    
    const content = crearElemento('div', 'card-content', `
        <h4 class="card-title">${escapeHTML(game.nombre)}</h4>
        <p class="card-description">${escapeHTML(game.descripcion_corta)}</p>
    `);
    if (game.generos?.length > 0) {
        const tagsDiv = crearElemento('div', 'card-tags', crearTagsHTML(game.generos));
        content.appendChild(tagsDiv);
    }
    const footer = crearElemento('div', 'card-footer', '');
    if (game.estado || game.descargas) {
        footer.appendChild(crearElemento('span', '', `${game.estado ? `<span class="tag-blue" style="font-size: 10px; padding: 2px 6px; border-radius: 4px; margin-right: 5px;">${escapeHTML(game.estado)}</span>` : ''} ${game.descargas ? `<small>${escapeHTML(game.descargas)}</small>` : ''}`));
    }
    const button = crearElemento('button', 'button button-primary button-small', 'Ver más');
    button.addEventListener('click', (e) => { e.stopPropagation(); openModal(game); });
    footer.appendChild(button);
    content.appendChild(footer);
    card.appendChild(content);
    return card;
}

function renderGamesSection() {
    const gamesSection = crearElemento('section', 'section games-section', '');
    gamesSection.id = 'section-games';
    const container = crearElemento('div', 'container');
    container.appendChild(crearElemento('h2', '', 'Nuestros Juegos'));
    
    const grid = crearElemento('div', 'games-grid', '');
    if (appData.games?.length > 0) {
        const fragment = document.createDocumentFragment();
        appData.games.forEach(game => fragment.appendChild(renderGameCard(game)));
        grid.appendChild(fragment);
    } else {
        grid.innerHTML = '<p>No hay juegos disponibles por el momento.</p>';
    }
    container.appendChild(grid);
    gamesSection.appendChild(container);
    appContainer.appendChild(gamesSection);
}

function renderModal() {
    const modalOverlay = crearElemento('div', 'modal-overlay', '');
    modalOverlay.id = 'modal';
    const modal = crearElemento('div', 'modal', '');
    const closeBtn = crearElemento('button', 'modal-close', '✕');
    closeBtn.setAttribute('aria-label', 'Cerrar modal');
    closeBtn.addEventListener('click', closeModal);
    modal.appendChild(closeBtn);
    const content = crearElemento('div', 'modal-content', '');
    content.id = 'modal-content';
    modal.appendChild(content);
    modalOverlay.addEventListener('click', (e) => { if (e.target === modalOverlay) closeModal(); });
    modalOverlay.appendChild(modal);
    appContainer.appendChild(modalOverlay);
}

function renderFooter() {
    const footer = crearElemento('footer', '', `<div class="container"><div class="footer-content"><p class="footer-text">&copy; 2024 ${escapeHTML(appData.app.nombre)}. Todos los derechos reservados.</p></div></div>`);
    appContainer.appendChild(footer);
}

function render() {
    appContainer.innerHTML = '';
    renderHeader(); renderHero(); renderAbout(); renderGamesSection(); renderModal(); renderFooter();
    attachEventListeners();
    setupKeyboardShortcuts();
    attachButtonFeedback();
    setupLazyLoading();
    setupAccessibility();
    addStructuredData();
    Logger.info('Aplicación renderizada y optimizada');
}

// ===================================
// 5. INICIALIZACIÓN & EVENTOS
// ===================================

async function init() {
    console.log('Inicializando aplicación...');
    
    // Forzar limpieza de caché para asegurar que se carguen los datos actualizados
    if (window.localStorage) {
        localStorage.removeItem('gamesCache');
    }
    
    // Asignar contenedor principal ahora que el DOM está listo
    appContainer = document.getElementById('app');
    
    if (!appContainer) {
        console.error('No se encontró el elemento #app en el DOM');
        return;
    }

    changeState(APP_STATES.LOADING);
    const data = await loadData();
    if (data) {
        changeState(APP_STATES.LOADED);
        render();
        setTimeout(runTests, 1000);
    }
}

document.addEventListener('DOMContentLoaded', init);

function attachEventListeners() {
    const gamesGrid = document.querySelector('.games-grid');
    if (gamesGrid) {
        gamesGrid.addEventListener('click', (e) => {
            const card = e.target.closest('.game-card');
            if (card && !e.target.closest('a')) {
                const game = appData.games.find(g => g.id === card.getAttribute('data-game-id'));
                if (game) openModal(game);
            }
        });
    }
    const socialLinksContainer = document.querySelector('.social-links');
    if (socialLinksContainer) {
        socialLinksContainer.addEventListener('click', (e) => {
            const link = e.target.closest('.social-link');
            if (link) Logger.info('Abriendo red social:', link.getAttribute('href'));
        });
    }
    const modal = document.getElementById('modal');
    if (modal) {
        const closeBtn = modal.querySelector('.modal-close');
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    }
    document.querySelectorAll('a[href^="#"]').forEach(link => {
        link.addEventListener('click', (e) => {
            const href = link.getAttribute('href');
            if (href !== '#') { e.preventDefault(); scrollToSection(href); }
        });
    });
}

function attachButtonFeedback() {
    document.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('mousedown', () => btn.style.transform = 'scale(0.98)');
        btn.addEventListener('mouseup', () => btn.style.transform = 'scale(1)');
        btn.addEventListener('mouseleave', () => btn.style.transform = 'scale(1)');
    });
}

function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            const modal = document.getElementById('modal');
            if (modal?.classList.contains('active')) closeModal();
        }
    });
    window.addEventListener('resize', debounce(() => Logger.debug('Ventana redimensionada'), 250));
}

function openModal(game) {
    selectedGame = game;
    changeState(APP_STATES.MODAL_OPEN);
    const modal = document.getElementById('modal');
    const modalContent = document.getElementById('modal-content');
    if (!modal || !modalContent) return;

    modalContent.innerHTML = `
        <div class="modal-hero-container">
            <div style="width: 100%;">
                <img src="${escapeHTML(game.imagen)}" alt="${escapeHTML(game.nombre)}" class="modal-hero-image" onerror="this.src='https://via.placeholder.com/400x300?text=Imagen+no+disponible'">
            </div>
            ${game.screenshots && game.screenshots.length > 0 ? `
                <div class="modal-screenshots-grid">
                    ${game.screenshots.map(src => `<img src="${escapeHTML(src)}" alt="Captura de ${escapeHTML(game.nombre)}" class="modal-screenshot" onclick="window.open('${escapeHTML(src)}', '_blank')">`).join('')}
                </div>
            ` : ''}
        </div>
        
        <h2 class="modal-game-title">${escapeHTML(game.nombre)}</h2>
        
        <div style="margin: 1rem 0;">
            ${game.generos?.length > 0 ? `<p>${crearTagsHTML(game.generos)}</p>` : ''}
        </div>
        
        ${game.estado ? `<p><strong>Estado:</strong> ${escapeHTML(game.estado)}</p>` : ''}
        
        <p class="modal-game-desc">${escapeHTML(game.descripcion_completa)}</p>
        
        ${game.detalles ? `
            <div class="modal-details-card">
                <h4 class="modal-details-title">Detalles Técnicos</h4>
                <ul class="modal-details-list">
                    ${game.detalles.version ? `<li class="modal-details-item"><strong>Versión:</strong> ${escapeHTML(game.detalles.version)}</li>` : ''}
                    ${game.detalles.tamano ? `<li class="modal-details-item"><strong>Tamaño:</strong> ${escapeHTML(game.detalles.tamano)}</li>` : ''}
                    ${game.detalles.requiereConexion !== undefined ? `<li class="modal-details-item"><strong>Conexión:</strong> ${game.detalles.requiereConexion ? 'Requerida' : 'Opcional'}</li>` : ''}
                    ${game.detalles.idiomas ? `<li class="modal-details-item"><strong>Idiomas:</strong> ${escapeHTML(game.detalles.idiomas.join(', '))}</li>` : ''}
                </ul>
            </div>` : ''}
        
        <div class="modal-download-section">
            <h4 class="modal-download-title">Descargar Juego</h4>
            <div class="modal-download-buttons">
                ${game.plataformas.map(plat => `<a href="${escapeHTML(plat.url)}" target="_blank" rel="noopener noreferrer" class="button button-secondary" title="Descargar desde ${escapeHTML(plat.nombre)}">${plat.icono || ''} ${escapeHTML(plat.nombre)}</a>`).join('')}
            </div>
        </div>`;
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    setTimeout(() => modal.querySelector('.modal-close')?.focus(), 100);
}

function closeModal() {
    const modal = document.getElementById('modal');
    if (!modal) return;
    modal.classList.remove('active');
    document.body.style.overflow = 'auto';
    selectedGame = null;
    changeState(APP_STATES.LOADED);
}

function runTests() {
    Logger.info('=== INICIANDO TESTS ===');
    const tests = [
        { name: 'Datos cargados', pass: appData !== null },
        { name: 'Al menos un juego', pass: appData?.games?.length > 0 },
        { name: 'Header renderizado', pass: !!document.querySelector('header') },
        { name: 'Modal renderizado', pass: !!document.getElementById('modal') },
        { name: 'Cards renderizadas', pass: document.querySelectorAll('.game-card').length > 0 }
    ];
    let passed = 0;
    tests.forEach(t => {
        console.log(`${t.pass ? '✓' : '✗'} ${t.name}`);
        if (t.pass) passed++;
    });
    Logger.info(`=== ${passed}/${tests.length} Tests Pasados ===`);
}
