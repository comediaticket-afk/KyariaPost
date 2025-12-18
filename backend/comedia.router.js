const express = require("express");
const axios = require("axios");

const router = express.Router();

const COMEDIATICKET_BASE = process.env.COMEDIATICKET_BASE || "http://localhost:3004";

router.get("/posts-rrss", async (req, res) => {
  const { from, to } = req.query;
  const country = req.headers.country || req.headers.Country || "1";

  if (!from || !to) {
    return res.status(400).json({
      ok: false,
      message: "Debe enviar from y to (YYYY-MM-DD)"
    });
  }

  try {
    const resp = await axios.get(`${COMEDIATICKET_BASE}/api/v1/post-rrss/posts-rrss`, {
      params: { from, to },
      headers: { Country: country }
    });

    // resp.data ya viene con { ok:true, data:[...] }
    return res.json(resp.data);
  } catch (error) {
    console.error("Error consumiendo ComediaTicket:", error.response?.data || error.message);
    return res.status(502).json({
      ok: false,
      message: "No se pudo obtener posts RRSS desde ComediaTicket",
      raw: error.response?.data || null
    });
  }
});

module.exports = router;
