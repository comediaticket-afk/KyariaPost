// app/app.js
// ✅ API_BASE dinámico (funciona en local y en producción)
const API_BASE = (() => {
    // 1) Si defines window.__API_BASE__ desde el HTML, úsalo
    if (window.__API_BASE__) return window.__API_BASE__.replace(/\/$/, "");

    // 2) Si estás sirviendo frontend desde el MISMO backend (express static),
    // usa el mismo origen (dominio + puerto actual)
    return window.location.origin;
})();



let posts = [];
let nextId = 1;

const $ = (q) => document.querySelector(q);

// ------------------------------------------
// TRAE LOS POSTS PREPARADOS DESDE EL BACKEND
// ------------------------------------------

async function loadPostsFromComedia() {
    try {
        const fromEl = document.getElementById("fecha-desde");
        const toEl = document.getElementById("fecha-hasta");

        const from = fromEl?.value || null;
        const to = toEl?.value || null;

        if (!from || !to) {
            notify("warn", "Debes seleccionar un rango de fechas.");
            return;
        }

        notify("info", "Consultando eventos en ComediaTicket...");

        const res = await axios.get(API_BASE + "/post-rrss/posts-rrss", {
            params: { from, to },
            headers: { Country: 1 }
        });

        if (!res.data || !res.data.ok) {
            console.error("Respuesta backend /post-rrss/posts-rrss:", res.data);
            notify("error", "No se pudieron cargar eventos desde ComediaTicket.");
            return;
        }

        const data = res.data.data || [];

        posts = [];

        data.forEach((row) => {
            posts.push({
                id: nextId++,

                // 👉 lo que va al textarea
                caption: row.texto || "",

                // 👉 imagen principal
                images: row.imagenUrl ? [row.imagenUrl] : [],

                // 👉 ya no usamos programación automática
                scheduledAt: null,

                // 👉 metadata opcional (por si después la quieres)
                meta: {
                    eventId: row.id,
                },
            });
        });

        renderPosts();

        notify(
            "success",
            `Se cargaron ${posts.length} publicaciones desde ComediaTicket.`
        );
    } catch (e) {
        console.error("Error en loadPostsFromComedia:", e.response?.data || e);
        notify("error", "Ocurrió un error al cargar los eventos.");
    }
}


// --------------------------
// INICIO
// --------------------------

document.addEventListener("DOMContentLoaded", () => {

    const btnLoadComedia = document.getElementById("btn-load-comedia");
    if (btnLoadComedia) btnLoadComedia.onclick = loadPostsFromComedia;

    const btnConnect = $("#btn-connect-fb");
    if (btnConnect) {
        btnConnect.onclick = () => {
            window.location.href = API_BASE + "/auth/facebook/login";
        };
    }

    const btnAddPost = $("#btn-add-post");
    if (btnAddPost) btnAddPost.onclick = onAddPost;

    const btnPublishAll = $("#btn-publish-all");
    if (btnPublishAll) btnPublishAll.onclick = publishAllPosts;

    checkStatus();
    renderPosts();
});

// --------------------------
// VISTAS LOGIN / APP
// --------------------------

function showLoginView() {
    const loginView = $("#login-view");
    const appView = $("#app-view");
    const status = $("#status");

    if (loginView) loginView.classList.remove("hidden");
    if (appView) appView.classList.add("hidden");
    if (status) {
        status.textContent = "⚠️ No estás conectado. Inicia sesión con Facebook para continuar.";
        status.classList.remove("ok");
        status.classList.add("error");
    }
}

function showAppView() {
    const loginView = $("#login-view");
    const appView = $("#app-view");

    if (loginView) loginView.classList.add("hidden");
    if (appView) appView.classList.remove("hidden");

    loadMe();
}

async function checkStatus() {
    try {
        const res = await axios.get(API_BASE + "/status");
        const st = $("#status");

        if (st) st.classList.remove("ok", "error");

        const connectedUser = res.data.connectedUser;
        const connectedPage = res.data.connectedPage;

        if (connectedUser) {
            showAppView();

            if (st) {
                st.textContent = connectedPage
                    ? "✅ Conectado a Facebook y con página configurada."
                    : "⚠️ Conectado a Facebook, pero no se encontró ninguna página.";
                st.classList.add("ok");
            }
        } else {
            showLoginView();
        }
    } catch (e) {
        console.error(e);
        const st = $("#status");
        if (st) st.textContent = "❌ Backend no responde.";
        showLoginView();
        notify("error", "No se pudo contactar al backend.");
    }
}

async function loadMe() {
    try {
        const res = await axios.get(API_BASE + "/me");
        if (!res.data.ok) return;

        const avatar = $("#user-avatar");
        const name = $("#user-name");

        if (avatar && res.data.picture) avatar.src = res.data.picture;
        if (name) name.textContent = res.data.name || "";
    } catch (e) {
        console.warn("No se pudo cargar /me:", e.response?.data || e);
    }
}

// --------------------------
// MANEJO DE PUBLICACIONES
// --------------------------

function onAddPost() {
    const newPost = {
        id: nextId++,
        caption: "",
        images: [],
        scheduledAt: null,
    };

    posts.push(newPost);
    renderPosts();
}

function renderPosts() {
    const list = $("#post-list");
    if (!list) return;

    list.innerHTML = "";

    if (posts.length === 0) {
        list.innerHTML = `<li class="empty-text">No hay publicaciones.</li>`;
        return;
    }

    posts.forEach((p) => {
        const li = document.createElement("li");
        li.className = "post-item";
        li.dataset.id = p.id;

        const bar = document.createElement("div");
        bar.className = "post-toolbar";

        const btnSchedule = document.createElement("button");
        btnSchedule.type = "button";
        btnSchedule.className = "icon-square-btn";
        btnSchedule.title = "Programar fecha y hora";
        btnSchedule.innerHTML = `<span class="material-icons">schedule</span>`;
        btnSchedule.onclick = () => toggleScheduleInput(p.id);

        const btnImages = document.createElement("button");
        btnImages.type = "button";
        btnImages.className = "icon-square-btn";
        btnImages.title = "Configurar imágenes";
        btnImages.innerHTML = `<span class="material-icons">image</span>`;
        btnImages.onclick = () => openImagesEditor(p.id);

        const scheduleInput = document.createElement("input");
        scheduleInput.type = "datetime-local";
        scheduleInput.className = "schedule-input hidden";
        scheduleInput.value = p.scheduledAt || "";
        scheduleInput.onchange = () => {
            p.scheduledAt = scheduleInput.value || null;
            updateScheduleLabel(p, scheduleLabel);
        };

        const scheduleLabel = document.createElement("span");
        scheduleLabel.className = "schedule-label";
        scheduleLabel.textContent = p.scheduledAt
            ? p.scheduledAt.replace("T", " ")
            : "Sin programación";

        bar.appendChild(btnSchedule);
        bar.appendChild(btnImages);
        bar.appendChild(scheduleInput);
        bar.appendChild(scheduleLabel);

        const row = document.createElement("div");
        row.className = "post-row";

        const thumb = document.createElement("div");
        thumb.className = "post-row-thumb";

        if (p.images && p.images.length > 0) {
            thumb.style.backgroundImage = `url("${p.images[0]}")`;
            thumb.style.backgroundSize = "cover";
            thumb.style.backgroundPosition = "center";

            if (p.images.length > 1) {
                const badge = document.createElement("span");
                badge.className = "thumb-badge";
                badge.textContent = `+${p.images.length - 1}`;
                thumb.appendChild(badge);
            }
        } else {
            thumb.innerHTML = `<span class="material-icons">image</span>`;
        }

        thumb.onclick = () => openImagesEditor(p.id);

        const textContainer = document.createElement("div");
        textContainer.className = "post-row-text";

        const textarea = document.createElement("textarea");
        textarea.className = "post-row-textarea";
        textarea.placeholder = "Escribe aquí el texto de la publicación…";
        textarea.value = p.caption || "";
        textarea.addEventListener("input", () => {
            p.caption = textarea.value;
        });

        textContainer.appendChild(textarea);

        const btnDelete = document.createElement("button");
        btnDelete.type = "button";
        btnDelete.className = "icon-trash-btn";
        btnDelete.title = "Eliminar publicación";
        btnDelete.innerHTML = `<span class="material-icons">delete</span>`;
        btnDelete.onclick = () => deletePost(p.id);

        row.appendChild(thumb);
        row.appendChild(textContainer);
        row.appendChild(btnDelete);

        li.appendChild(bar);
        li.appendChild(row);

        list.appendChild(li);

        updateScheduleLabel(p, scheduleLabel);
    });
}

function updateScheduleLabel(post, labelEl) {
    if (!labelEl) return;
    labelEl.textContent = post.scheduledAt
        ? post.scheduledAt.replace("T", " ")
        : "Sin programación";
}

function toggleScheduleInput(id) {
    const li = document.querySelector(`.post-item[data-id="${id}"]`);
    if (!li) return;

    const input = li.querySelector(".schedule-input");
    if (!input) return;

    input.classList.toggle("hidden");

    if (!input.classList.contains("hidden")) {
        input.focus();
        if (input.showPicker) input.showPicker();
    }
}

async function openImagesEditor(id) {
    const post = posts.find((p) => p.id === id);
    if (!post) return;

    const current = (post.images || []).join("\n");
    const msg = "Ingresa de 1 a 10 URLs de imagen.\nUna URL por línea.";

    const input = await kpPrompt(msg, current);
    if (input === null) return;

    const urls = input
        .split(/\r?\n|,/)
        .map((u) => u.trim())
        .filter((u) => u.length > 0);

    if (urls.length === 0) {
        notify("warn", "Debes ingresar al menos una URL.");
        return;
    }

    if (urls.length > 10) {
        notify("warn", "Máximo 10 imágenes; se usarán solo las primeras 10.");
    }

    post.images = urls.slice(0, 10);
    renderPosts();
}

function deletePost(id) {
    posts = posts.filter((p) => p.id !== id);
    renderPosts();
    notify("info", `Post ${id} eliminado.`);
}

// --------------------------
// PUBLICAR (FB + IG)
// --------------------------

async function publishPostNow(id) {
    const post = posts.find((p) => p.id === id);
    if (!post) return notify("error", "Post no encontrado.");

    if (!post.caption || !post.caption.trim()) {
        return notify("warn", `El post ${id} no tiene texto.`);
    }

    if (!post.images || post.images.length === 0) {
        return notify("warn", `El post ${id} debe tener al menos una imagen.`);
    }

    const firstImage = post.images[0];

    const isValidUrl =
        firstImage.startsWith("http://") || firstImage.startsWith("https://");
    if (!isValidUrl) {
        return notify("error", `La URL del post ${id} no es válida.`);
    }

    const payload = {
        caption: post.caption,
        imageUrl: firstImage,
        images: post.images,
        scheduledAt: post.scheduledAt,
    };

    console.log("🚀 Publicando post", id, payload);

    // Facebook
    try {
        const resFb = await axios.post(API_BASE + "/publish/facebook", payload);
        if (resFb.data?.ok) {
            notify("success", `Post ${id} enviado a Facebook.`);
        } else {
            notify("error", `FB error: ${resFb.data?.message || "Error desconocido"}`);
        }
    } catch (e) {
        console.error("Error FB:", e.response?.data || e);
        notify("error", `Error publicando en Facebook (post ${id}).`);
    }

    // Instagram
    try {
        const resIg = await axios.post(API_BASE + "/publish/instagram", payload);
        if (resIg.data?.ok) {
            notify("success", `Post ${id} enviado a Instagram.`);
        } else {
            notify("error", `IG error: ${resIg.data?.message || "Error desconocido"}`);
        }
    } catch (e) {
        console.error("Error IG:", e.response?.data || e);
        notify("error", `Error publicando en Instagram (post ${id}).`);
    }
}

async function publishAllPosts() {
    if (posts.length === 0) {
        notify("info", "No hay publicaciones para enviar.");
        return;
    }

    const ok = await kpConfirm("¿Publicar todos los posts en Facebook + Instagram?");
    if (!ok) return;

    for (const p of posts) {
        await publishPostNow(p.id);
    }
    notify("success", "Se intentó publicar todos los posts.");
}

// --------------------------
// NOTIFICACIONES
// --------------------------

function notify(type = "success", message = "") {
    const container = document.getElementById("notify-container");
    if (!container) return;

    const div = document.createElement("div");
    div.className = `notify ${type}`;
    div.textContent = message;

    container.appendChild(div);
    div.offsetHeight;

    setTimeout(() => div.remove(), 3500);
}

// --------------------------
// MODALES
// --------------------------

function kpConfirm(text) {
    const modal = document.getElementById("modal-confirm");
    const label = document.getElementById("modal-confirm-text");
    const btnOk = document.getElementById("modal-confirm-ok");
    const btnCancel = document.getElementById("modal-confirm-cancel");

    if (!modal || !label || !btnOk || !btnCancel) {
        return Promise.resolve(window.confirm(text));
    }

    return new Promise((resolve) => {
        label.textContent = text;
        modal.classList.remove("hidden");

        const clean = (result) => {
            modal.classList.add("hidden");
            btnOk.onclick = null;
            btnCancel.onclick = null;
            resolve(result);
        };

        btnOk.onclick = () => clean(true);
        btnCancel.onclick = () => clean(false);
    });
}

function kpPrompt(text, initialValue = "") {
    const modal = document.getElementById("modal-input");
    const label = document.getElementById("modal-input-text");
    const textarea = document.getElementById("modal-input-value");
    const btnOk = document.getElementById("modal-input-ok");
    const btnCancel = document.getElementById("modal-input-cancel");

    if (!modal || !label || !textarea || !btnOk || !btnCancel) {
        const val = window.prompt(text, initialValue);
        return Promise.resolve(val === null ? null : val);
    }

    return new Promise((resolve) => {
        label.textContent = text;
        textarea.value = initialValue;
        modal.classList.remove("hidden");

        const clean = (result) => {
            modal.classList.add("hidden");
            btnOk.onclick = null;
            btnCancel.onclick = null;
            resolve(result);
        };

        btnOk.onclick = () => clean(textarea.value.trim());
        btnCancel.onclick = () => clean(null);
    });
}

// --------------------------
// UTILIDADES
// --------------------------

function toDatetimeLocal(fechaStr) {
    if (!fechaStr) return null;
    const [datePart, timePart] = fechaStr.split(" ");
    if (!timePart) return datePart;
    const [hh, mm] = timePart.split(":");
    return `${datePart}T${hh}:${mm}`;
}
