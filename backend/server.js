// backend/server.js
require("dotenv").config();

const express = require("express");
const axios = require("axios");
const cors = require("cors");
const path = require("path");

const app = express();

// =======================
// MIDDLEWARES
// =======================
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// =======================
// CREDENCIALES META
// =======================
const APP_ID = process.env.META_APP_ID || "1381796366825468";
const APP_SECRET = process.env.META_APP_SECRET || "6f20461e05bbff5004d314bdb57cd3ef";
const BASE_URL = process.env.BASE_URL || "http://localhost:8000";
const REDIRECT_URI = `${BASE_URL}/auth/facebook/callback`;

// =======================
// TOKENS EN MEMORIA
// =======================
let LONG_LIVED_TOKEN = null;
let GLOBAL_PAGE_ID = null;
let GLOBAL_PAGE_ACCESS_TOKEN = null;
// (si usas esto, decláralo también)
let GLOBAL_IG_USER_ID = null;


const PORT = process.env.PORT || 8000;
// =======================
// ROUTERS (COMEDIA TICKET)
// =======================
const comediaRouter = require("./comedia.router");
app.use("/post-rrss", comediaRouter);

// (si quieres mantener el antiguo también, opcional)

// ======================================================================
// HELPERS
// ======================================================================

async function publishToFacebook({ pageId, pageAccessToken, caption, imageUrl }) {
    console.log("➡ publishToFacebook()", {
        pageId,
        tokenLen: pageAccessToken?.length || 0,
        captionPreview: caption?.slice(0, 50),
        imageUrl,
    });

    try {
        const fbPhotoResp = await axios.post(
            `https://graph.facebook.com/v24.0/${pageId}/photos`,
            null,
            {
                params: {
                    caption,
                    url: imageUrl,
                    access_token: pageAccessToken,
                },
            }
        );

        console.log("✅ Publicado en Facebook OK:", fbPhotoResp.data);
        return { ok: true, data: fbPhotoResp.data };
    } catch (e) {
        console.error("ERR publishToFacebook:", e.response?.data || e.toString());
        return {
            ok: false,
            message: e.response?.data?.error?.message || "Error al publicar en Facebook",
            raw: e.response?.data || null,
        };
    }
}

async function publishToInstagram({ pageId, pageAccessToken, caption, imageUrl }) {
    console.log("➡ publishToInstagram()", {
        pageId,
        tokenLen: pageAccessToken?.length || 0,
        captionPreview: caption?.slice(0, 50),
        imageUrl,
    });

    try {
        // 1) Obtener cuenta IG asociada a la página
        const igResp = await axios.get(
            `https://graph.facebook.com/v24.0/${pageId}`,
            {
                params: {
                    fields: "instagram_business_account",
                    access_token: pageAccessToken,
                },
            }
        );

        console.log("🔍 IG info de la página:", JSON.stringify(igResp.data, null, 2));

        const igBiz = igResp.data.instagram_business_account;
        if (!igBiz || !igBiz.id) {
            console.warn("⚠️ IG sin business account:", igResp.data);
            return {
                ok: false,
                message: "Respuesta real de la API (sin interpretar):",
                raw: igResp.data,     // Muestra tal cual lo que respondió Meta
            };
        }

        const igUserId = igBiz.id;
        console.log("📸 IG conectado:", igUserId);

        // 2) Crear media container
        const igMedia = await axios.post(
            `https://graph.facebook.com/v24.0/${igUserId}/media`,
            null,
            {
                params: {
                    image_url: imageUrl,
                    caption,
                    access_token: pageAccessToken,
                },
            }
        );
        console.log("📤 IG media creada:", igMedia.data);

        // 3) Publicar media
        const igPublish = await axios.post(
            `https://graph.facebook.com/v24.0/${igUserId}/media_publish`,
            null,
            {
                params: {
                    creation_id: igMedia.data.id,
                    access_token: pageAccessToken,
                },
            }
        );

        console.log("✅ Publicado en Instagram OK:", igPublish.data);
        return { ok: true, data: igPublish.data };
    } catch (e) {
        console.error("ERR publishToInstagram:", e.response?.data || e.toString());
        return {
            ok: false,
            message: e.response?.data?.error?.message || "Error al publicar en Instagram",
            raw: e.response?.data || null,
        };
    }
}

// ======================================================================
// ENDPOINTS
// ======================================================================

// Estado general: ¿hay sesión + página configurada?
app.get("/status", (req, res) => {
    const hasUserToken = !!LONG_LIVED_TOKEN;
    const hasPage = !!GLOBAL_PAGE_ID && !!GLOBAL_PAGE_ACCESS_TOKEN;

    console.log("🔎 /status =>", {
        hasUserToken,
        hasPage,
        GLOBAL_PAGE_ID,
        tokenLen: GLOBAL_PAGE_ACCESS_TOKEN?.length || 0,
    });

    res.json({
        ok: true,
        connectedUser: hasUserToken,
        connectedPage: hasPage,
        connected: hasUserToken && hasPage,
        pageId: GLOBAL_PAGE_ID,
        instagramReady: hasPage,
    });
});

// Redirección a login de Facebook (con scopes de páginas + IG)
app.get("/auth/facebook/login", (req, res) => {
    const scopes = [
        "pages_show_list",
        "pages_read_engagement",
        "pages_manage_posts",
    ].join(",");



    const url =
        `https://www.facebook.com/v24.0/dialog/oauth` +
        `?client_id=${APP_ID}` +
        `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
        `&scope=${encodeURIComponent(scopes)}` +
        `&response_type=code`;

    console.log("➡ Redirigiendo a Meta OAuth con scopes:", scopes);
    res.redirect(url);
});

// Callback OAuth de Facebook
app.get("/auth/facebook/callback", async (req, res) => {
    const { code } = req.query;
    if (!code) return res.status(400).send("Falta ?code");

    try {
        // 1) Intercambiar code por token corto
        const shortTokenResp = await axios.get(
            "https://graph.facebook.com/v24.0/oauth/access_token",
            {
                params: {
                    client_id: APP_ID,
                    client_secret: APP_SECRET,
                    redirect_uri: REDIRECT_URI,
                    code,
                },
            }
        );

        const shortToken = shortTokenResp.data.access_token;
        console.log(
            "🔹 Token corto recibido len=",
            shortToken.length,
            "preview=",
            shortToken.slice(0, 15) + "..."
        );

        // 2) Intercambiar token corto por token largo (usuario)
        const longTokenResp = await axios.get(
            "https://graph.facebook.com/v24.0/oauth/access_token",
            {
                params: {
                    grant_type: "fb_exchange_token",
                    client_id: APP_ID,
                    client_secret: APP_SECRET,
                    fb_exchange_token: shortToken,
                },
            }
        );

        LONG_LIVED_TOKEN = longTokenResp.data.access_token;
        console.log(
            "🔸 Token largo guardado len=",
            LONG_LIVED_TOKEN.length,
            "preview=",
            LONG_LIVED_TOKEN.slice(0, 15) + "..."
        );

        // 3) Obtener páginas del usuario con el token largo
        console.log("➡ Consultando /me/accounts con token largo para obtener página...");
        const pagesResp = await axios.get(
            "https://graph.facebook.com/v24.0/me/accounts",
            { params: { access_token: LONG_LIVED_TOKEN } }
        );

        console.log("📄 /me/accounts (callback) RAW:", JSON.stringify(pagesResp.data, null, 2));

        const pages = pagesResp.data.data || [];
        console.log("🔹 Páginas encontradas:", pages.length);

        let chosenPage = null;
        let chosenIgId = null;

        for (const page of pages) {
            try {
                const info = await axios.get(
                    `https://graph.facebook.com/v24.0/${page.id}`,
                    {
                        params: {
                            fields: "instagram_business_account",
                            access_token: page.access_token,
                        },
                    }
                );

                console.log(
                    `🔎 Página ${page.name} (${page.id}) info IG:`,
                    JSON.stringify(info.data, null, 2)
                );

                const igBiz = info.data.instagram_business_account;
                if (igBiz && igBiz.id) {
                    chosenPage = page;
                    chosenIgId = igBiz.id;
                    console.log(
                        `✅ Esta página tiene Instagram Business: ${igBiz.id}`
                    );
                    break;
                }
            } catch (err) {
                console.warn(
                    `⚠️ Error consultando IG para la página ${page.name} (${page.id}):`,
                    err.response?.data || err.toString()
                );
            }
        }

        // Si ninguna tiene IG, usamos la primera como antes
        const finalPage = chosenPage || pages[0] || null;

        if (!finalPage) {
            console.warn("⚠️ El usuario no tiene páginas asociadas en /me/accounts");
            GLOBAL_PAGE_ID = null;
            GLOBAL_PAGE_ACCESS_TOKEN = null;
        } else {
            GLOBAL_PAGE_ID = finalPage.id;
            GLOBAL_PAGE_ACCESS_TOKEN = finalPage.access_token;
            GLOBAL_IG_USER_ID = chosenIgId || null; // si quieres guardar el IG aquí

            console.log(
                "✅ Página guardada en memoria:",
                finalPage.name,
                "ID=" + GLOBAL_PAGE_ID,
                "tokenLen=" + (GLOBAL_PAGE_ACCESS_TOKEN?.length || 0),
                "IG_ID=" + (GLOBAL_IG_USER_ID || "SIN IG")
            );
        }


        // Volver al frontend
        res.redirect("/");
    } catch (e) {
        console.error("ERR Callback Meta:", e.response?.data || e.toString());
        res.status(500).send("Error al procesar login de Facebook");
    }
});

// Info básica del usuario (para avatar y nombre en el frontend)
app.get("/me", async (req, res) => {
    if (!LONG_LIVED_TOKEN) {
        return res.status(401).json({ ok: false, message: "No hay sesión" });
    }

    try {
        const resp = await axios.get("https://graph.facebook.com/v24.0/me", {
            params: {
                fields: "id,name,picture",
                access_token: LONG_LIVED_TOKEN,
            },
        });

        res.json({
            ok: true,
            id: resp.data.id,
            name: resp.data.name,
            picture: resp.data.picture?.data?.url || null,
        });
    } catch (e) {
        console.error("ERR /me:", e.response?.data || e.toString());
        res.status(500).json({ ok: false, error: e.response?.data });
    }
});

// Endpoint de debug opcional: ver páginas con el token largo
app.get("/debug/pages", async (req, res) => {
    if (!LONG_LIVED_TOKEN) {
        return res.status(401).json({ ok: false, message: "No hay token largo" });
    }

    try {
        const pagesResp = await axios.get(
            "https://graph.facebook.com/v24.0/me/accounts",
            { params: { access_token: LONG_LIVED_TOKEN } }
        );
        res.json({ ok: true, data: pagesResp.data });
    } catch (e) {
        console.error("ERR /debug/pages:", e.response?.data || e.toString());
        res.status(500).json({ ok: false, error: e.response?.data });
    }
});

// =======================
// PUBLICAR SOLO EN FACEBOOK
// =======================
app.post("/publish/facebook", async (req, res) => {
    const { caption, imageUrl } = req.body;

    console.log("📝 /publish/facebook body:", { caption, imageUrl });

    if (!LONG_LIVED_TOKEN) {
        return res.status(400).json({ ok: false, message: "Haz login primero" });
    }

    if (!GLOBAL_PAGE_ID || !GLOBAL_PAGE_ACCESS_TOKEN) {
        return res.status(400).json({
            ok: false,
            message: "No hay página configurada en memoria. Vuelve a conectar con Facebook.",
        });
    }

    if (!caption || !imageUrl) {
        return res
            .status(400)
            .json({ ok: false, message: "Falta caption o imageUrl" });
    }

    const pageId = GLOBAL_PAGE_ID;
    const pageAccessToken = GLOBAL_PAGE_ACCESS_TOKEN;

    console.log(`➡ Publicando en Facebook usando página: ${pageId}`);

    const facebookResult = await publishToFacebook({
        pageId,
        pageAccessToken,
        caption,
        imageUrl,
    });

    console.log("📦 Resultado FB:", facebookResult);

    return res.status(facebookResult.ok ? 200 : 400).json({
        ok: facebookResult.ok,
        message: facebookResult.ok
            ? "Publicación realizada en Facebook."
            : "No se pudo publicar en Facebook.",
        facebook: facebookResult,
    });
});

// =======================
// PUBLICAR SOLO EN INSTAGRAM
// =======================
app.post("/publish/instagram", async (req, res) => {
    const { caption, imageUrl } = req.body;

    console.log("📝 /publish/instagram body:", { caption, imageUrl });

    if (!LONG_LIVED_TOKEN) {
        return res.status(400).json({ ok: false, message: "Haz login primero" });
    }

    if (!GLOBAL_PAGE_ID || !GLOBAL_PAGE_ACCESS_TOKEN) {
        return res.status(400).json({
            ok: false,
            message: "No hay página configurada en memoria / página sin token.",
        });
    }

    if (!caption || !imageUrl) {
        return res
            .status(400)
            .json({ ok: false, message: "Falta caption o imageUrl" });
    }

    const pageId = GLOBAL_PAGE_ID;
    const pageAccessToken = GLOBAL_PAGE_ACCESS_TOKEN;

    console.log(`➡ Publicando en Instagram usando página: ${pageId}`);

    const instagramResult = await publishToInstagram({
        pageId,
        pageAccessToken,
        caption,
        imageUrl,
    });

    console.log("📦 Resultado IG:", instagramResult);

    return res.status(instagramResult.ok ? 200 : 400).json({
        ok: instagramResult.ok,
        message: instagramResult.ok
            ? "Publicación realizada en Instagram."
            : "No se pudo publicar en Instagram.",
        instagram: instagramResult,
    });
});


// Debug: ver si la página tiene Instagram Business
app.get("/debug/ig", async (req, res) => {
    if (!GLOBAL_PAGE_ID || !GLOBAL_PAGE_ACCESS_TOKEN) {
        return res.status(400).json({
            ok: false,
            message: "No hay página o token de página en memoria. Haz login primero.",
        });
    }

    try {
        const resp = await axios.get(
            `https://graph.facebook.com/v24.0/${GLOBAL_PAGE_ID}`,
            {
                params: {
                    fields: "instagram_business_account",
                    access_token: GLOBAL_PAGE_ACCESS_TOKEN,
                },
            }
        );

        console.log("🔍 /debug/ig =>", JSON.stringify(resp.data, null, 2));
        res.json({ ok: true, data: resp.data });
    } catch (e) {
        console.error("ERR /debug/ig:", e.response?.data || e.toString());
        res.status(500).json({ ok: false, error: e.response?.data });
    }
});




app.listen(PORT, () => {
    console.log(`Backend RRSS corriendo en http://localhost:${PORT}`);
});


// =======================
// SERVIR FRONTEND
// =======================
const FRONTEND_DIR = path.join(__dirname, "../app");
app.use(express.static(FRONTEND_DIR));

app.get("/", (req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, "index.html"));
});
