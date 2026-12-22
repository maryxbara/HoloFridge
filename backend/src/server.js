import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { fetch } from "undici";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || true;

app.use(cors({ origin: ALLOWED_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));

const limiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests, try again later." }
});
app.use(limiter);

// Health check (support both /health and /healthcheck)
app.get("/health", (_req, res) => {
  res.status(200).json({ success: true, status: "ok", timestamp: new Date().toISOString() });
});

app.get("/healthcheck", (_req, res) => {
  res.status(200).json({ success: true, status: "ok", timestamp: new Date().toISOString() });
});

app.get("/api/models", async (_req, res) => {
  try {
    if (!OPENAI_API_KEY) return res.status(500).json({ error: "OPENAI_API_KEY is not set" });
    const r = await fetch("https://api.openai.com/v1/models", {
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      }
    });
    const body = await r.json();
    return res.status(r.status).json(body);
  } catch (e) {
    return res.status(500).json({ error: String(e) });
  }
});

const ChatSchema = z.object({
  model: z.string().optional(),
  messages: z.array(z.object({
    role: z.enum(["system", "user", "assistant"]),
    content: z.string().min(1)
  })).min(1)
});

app.post("/api/chat", async (req, res) => {
  try {
    if (!OPENAI_API_KEY) return res.status(500).json({ error: "OPENAI_API_KEY is not set" });

    const parsed = ChatSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid body", details: parsed.error.flatten() });

    const { messages, model } = parsed.data;
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ model: model || OPENAI_MODEL, messages, temperature: 0.2 })
    });

    const body = await r.json();
    if (!r.ok) return res.status(r.status).json(body);

    const choice = body?.choices?.[0];
    return res.json({
      model: body?.model,
      created: body?.created,
      message: choice?.message ?? null,
      usage: body?.usage ?? null
    });
  } catch (e) {
    return res.status(500).json({ error: String(e) });
  }
});

app.get("/", (_req, res) => {
  res.type("text").send("holo-fridge backend running. Try /health, /api/models, POST /api/chat");
});

// 404 handler - must come after all routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found`,
  });
});

const server = app.listen(PORT, () => {
  console.log(`> backend listening on http://localhost:${PORT}`);
});

server.on("error", (err) => {
  if (err && /** @type {any} */(err).code === "EADDRINUSE") {
    console.error(`Port ${PORT} in use. Change PORT in .env (e.g., 3030) or kill the other process.`);
  } else {
    console.error(err);
  }
});
