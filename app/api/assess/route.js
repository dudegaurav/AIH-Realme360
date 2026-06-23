// app/api/assess/route.js
// REALM360 Livestock Movement Risk Engine — Serverless Backend
// Next.js 14 App Router Route Handler
//
// All logic is server-side only:
//   - Open-Meteo weather fetch
//   - Six-overlay risk engine (deterministic, auditable)
//   - LLM rationale generation via OpenAI SDK (Groq-compatible)
//
// Required environment variables (set in Vercel dashboard or .env.local):
//   GROQ_BASE_URL   = https://api.groq.com/openai/v1
//   GROQ_API_KEY    = gsk_xxxxxxxxxxxxxxxxxxxx
//   LLM_MODEL       = llama3-70b-8192   (or any Groq-hosted model)

import { NextResponse } from "next/server";
import OpenAI from "openai";

// ─────────────────────────────────────────────────────────────────────────────
// LLM CLIENT — OpenAI SDK, Groq baseURL injected via env vars.
// Swap to OpenAI by setting GROQ_BASE_URL=https://api.openai.com/v1
// Swap to DeepSeek by setting GROQ_BASE_URL=https://api.deepseek.com/v1
// ─────────────────────────────────────────────────────────────────────────────
const llm = new OpenAI({
  baseURL: process.env.GROQ_BASE_URL,
  apiKey:  process.env.GROQ_API_KEY || "dummy_key_for_build",
});

const LLM_MODEL = process.env.LLM_MODEL || "llama3-70b-8192";

// ─────────────────────────────────────────────────────────────────────────────
// [ADDED] DEMO WEATHER OVERRIDE CONSTANTS
//
// When the frontend sends isDemoWeatherOverride: true (Scenario B only),
// the backend skips the live Open-Meteo call and injects these values instead.
// This guarantees deterministic scenario validation regardless of real weather.
//
// DEMO_RAIN_MM is set to 25mm — enough to fire:
//   ① Weather overlay:      +10 pts  (Math.floor(25/10) * 5 = 10)
//   ①b Road+Rain overlay:  +30 pts  (rain > 0 AND road is Partially Unsealed)
//   Total from weather:     +40 pts, -10% confidence
// ─────────────────────────────────────────────────────────────────────────────
const DEMO_WEATHER_OVERRIDE = {
  rainMM:   25,    // Representative wet-weather value for Scenario B validation
  tempMax:  32,    // Typical Queensland summer max temp
  apiError: false, // Not an API error — intentional override
  isDemo:   true,  // Surfaced to the UI weather chip for transparency
};

// ─────────────────────────────────────────────────────────────────────────────
// HELPER — Parse "lat, lon" string. Falls back to central QLD.
// ─────────────────────────────────────────────────────────────────────────────
function parseCoords(origin) {
  const parts = String(origin)
    .split(",")
    .map((s) => parseFloat(s.trim()));
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return { lat: parts[0], lon: parts[1] };
  }
  return { lat: -23.44, lon: 144.25 }; // Longreach, QLD default
}

// ─────────────────────────────────────────────────────────────────────────────
// OVERLAY 1 — Weather fetch via Open-Meteo (free, no API key required)
// Returns: { rainMM: number, tempMax: number, apiError: boolean }
// ─────────────────────────────────────────────────────────────────────────────
async function fetchWeather(lat, lon) {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${lat}&longitude=${lon}` +
      `&daily=precipitation_sum,temperature_2m_max` +
      `&forecast_days=2` +
      `&timezone=Australia%2FSydney`;

    const res = await fetch(url, { next: { revalidate: 1800 } }); // cache 30 min
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);

    const data = await res.json();
    const rainMM = (data.daily?.precipitation_sum ?? [0, 0])
      .reduce((sum, val) => sum + (val ?? 0), 0);
    const tempMax = data.daily?.temperature_2m_max?.[0] ?? 30;

    return { rainMM, tempMax, apiError: false };
  } catch (err) {
    console.error("[REALM360] Weather API error:", err.message);
    // Fail-safe: use a conservative 10mm fallback so engine still runs
    return { rainMM: 10, tempMax: 30, apiError: true };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CORE — Six-Overlay Risk Engine
// Deterministic, weighted, auditable — every point is traceable.
// Returns a structured riskObject used by both the response and the LLM prompt.
// ─────────────────────────────────────────────────────────────────────────────
function calculateRisk(inputs, weather) {
  let score       = 0;
  let confidence  = 100;
  let overlaysFired = 0;
  const triggers  = []; // plain-English audit trail of what fired

  // ── OVERLAY ⑥  COMPLIANCE HARD-STOP (evaluated FIRST — overrides everything)
  if (!inputs.nlisConfirmed) {
    return {
      score:         100,
      confidence:    Math.max(0, 100 - 15), // −15% for compliance uncertainty
      action:        "COMPLIANCE_FIRST",
      humanReview:   true,
      overlaysFired: 1,
      triggers: [
        "NLIS Transfer Records are NOT confirmed for this consignment.",
        "Compliance hard-stop override — all other overlays are superseded.",
        "Movement is legally non-compliant until records are verified in the national database.",
      ],
      weather,
    };
  }

  // ── OVERLAY ①  WEATHER & ROUTE
  const rainMM = weather.rainMM ?? 0;

  if (rainMM > 0) {
    const weatherPoints = Math.floor(rainMM / 10) * 5;
    if (weatherPoints > 0) {
      score += weatherPoints;
      overlaysFired++;
      triggers.push(
        `${rainMM.toFixed(1)}mm of rain forecast on the route in the next 48 hours (+${weatherPoints} points).`
      );
    }
  }

  // Road surface compounds weather risk
  if (rainMM > 0 && inputs.roadType !== "Sealed") {
    score      += 30;
    confidence -= 10;
    overlaysFired++;
    triggers.push(
      `Route includes ${inputs.roadType.toLowerCase()} road — wet conditions severely increase` +
      ` bogging risk and animal welfare exposure (+30 points, −10% confidence).`
    );
  } else if (inputs.roadType !== "Sealed") {
    // Dry unsealed still carries base risk
    score += 15;
    overlaysFired++;
    triggers.push(
      `Route includes ${inputs.roadType.toLowerCase()} road with no rain — passability is` +
      ` uncertain and conditions may deteriorate (+15 points).`
    );
  }

  // ── OVERLAY ②  ANIMAL WELFARE
  if (inputs.mobRisk === "High-Risk") {
    score      += 25;
    confidence -= 5;
    overlaysFired++;
    triggers.push(
      `Mob is classified High-Risk (pregnant, recently weaned, or heat-sensitive breed) —` +
      ` elevated welfare risk in transit (+25 points, −5% confidence).`
    );
  }

  // ── OVERLAY ③  OPERATIONAL URGENCY
  const deadlineHours = parseFloat(inputs.deadlineHours) || 9999;
  if (deadlineHours <= 24) {
    score += 15;
    overlaysFired++;
    triggers.push(
      `Fixed delivery deadline is within 24 hours — high urgency reduces flexibility` +
      ` to delay or reroute (+15 points).`
    );
  }

  // ── OVERLAY ④  TRANSPORT AVAILABILITY
  if (!inputs.transportConfirmed) {
    score      += 10;
    confidence -= 10;
    overlaysFired++;
    triggers.push(
      `Transport contractor availability is unconfirmed — movement may not proceed` +
      ` regardless of risk score (+10 points, −10% confidence).`
    );
  }

  // ── OVERLAY ⑤  TIMING PRESSURE
  const departureHours = parseFloat(inputs.departureHours) || 9999;
  if (departureHours < 6 && score > 40) {
    score      += 10;
    confidence -= 5;
    overlaysFired++;
    triggers.push(
      `Departure window is under 6 hours with a score already above 40 — insufficient` +
      ` time to act on recommendations (+10 points, −5% confidence).`
    );
  }

  // ── COMPOUND UNCERTAINTY PENALTY (3+ overlays fired simultaneously)
  if (overlaysFired >= 3) {
    confidence -= 5;
    triggers.push(
      `Three or more risk overlays fired simultaneously — compound uncertainty` +
      ` reduces system confidence (−5% additional).`
    );
  }

  // ── CLAMP OUTPUTS
  score      = Math.min(score, 100);
  confidence = Math.max(0, confidence);

  // ── DETERMINE ACTION CODE
  let action;
  if (score <= 35 && confidence >= 85) {
    action = "GO";
  } else if (score > 75 || confidence < 80) {
    action = "HOLD_ESCALATE";
  } else if (inputs.roadType !== "Sealed" && score > 35) {
    action = "REROUTE";
  } else if (deadlineHours <= 24) {
    action = "NOTIFY_PROCESSOR";
  } else {
    action = "DELAY";
  }

  // ── HUMAN REVIEW FLAG
  const humanReview = score > 75 || confidence < 80;

  return {
    score,
    confidence,
    action,
    humanReview,
    overlaysFired,
    triggers,
    weather,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// LLM — Generate exactly 3 plain-English rationale bullet points.
// Uses OpenAI SDK pointed at Groq (or any compatible endpoint).
// Falls back to the engine's own trigger strings on any LLM failure.
// ─────────────────────────────────────────────────────────────────────────────
async function generateRationale(riskObject, inputs) {
  const ACTION_LABELS = {
    GO:               "LOW RISK — Proceed with movement as planned",
    DELAY:            "MODERATE RISK — Delay departure and reassess",
    REROUTE:          "MODERATE-HIGH RISK — Reroute via sealed alternative",
    NOTIFY_PROCESSOR: "ACTION REQUIRED — Contact processor regarding risk conditions",
    HOLD_ESCALATE:    "HIGH/CRITICAL RISK — Do not move; escalate to Fleet Manager",
    COMPLIANCE_FIRST: "CRITICAL — Complete NLIS transfer records before any movement",
  };

  const systemPrompt =
    `You are the REALM360 Livestock Movement Risk Engine AI advisor. ` +
    `You produce plain-English risk rationale for Australian cattle producers ` +
    `reading on a mobile phone in the field. Be direct, specific, and practical. ` +
    `Never use technical jargon. Never mention "overlays", "confidence scores", ` +
    `or internal system terminology. Write as if briefing a producer face-to-face.`;

  const userPrompt =
    `Based on the following risk assessment, write EXACTLY 3 bullet points explaining ` +
    `why this score was given. Each bullet must start with "•". ` +
    `Return ONLY the 3 bullets — no preamble, no trailing text, no numbering.\n\n` +
    `Risk Score: ${riskObject.score}/100\n` +
    `Confidence: ${riskObject.confidence}%\n` +
    `Recommended Action: ${ACTION_LABELS[riskObject.action] ?? riskObject.action}\n` +
    `Human Review Required: ${riskObject.humanReview ? "YES" : "NO"}\n` +
    `Origin: ${inputs.origin}\n` +
    `Destination: ${inputs.destination}\n` +
    `Livestock: ${inputs.livestockType}, Mob Classification: ${inputs.mobRisk}\n` +
    `Departure in: ${inputs.departureHours} hours\n` +
    `Delivery deadline in: ${inputs.deadlineHours} hours\n` +
    `Worst road section: ${inputs.roadType}\n` +
    `Transport confirmed: ${inputs.transportConfirmed ? "Yes" : "No"}\n` +
    `NLIS records confirmed: ${inputs.nlisConfirmed ? "Yes" : "No"}\n` +
    `48-hour forecast rain: ${riskObject.weather?.rainMM?.toFixed(1) ?? "N/A"}mm\n` +
    `Max forecast temp: ${riskObject.weather?.tempMax ?? "N/A"}°C\n` +
    `Risk triggers: ${riskObject.triggers.join(" | ")}`;

  try {
    const completion = await llm.chat.completions.create({
      model:       LLM_MODEL,
      max_tokens:  300,
      temperature: 0.4,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user",   content: userPrompt   },
      ],
    });

    const text = completion.choices?.[0]?.message?.content ?? "";
    const bullets = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("•"))
      .map((line) => line.replace(/^•\s*/, "").trim())
      .filter(Boolean);

    // Must have at least 1 bullet to be considered valid
    if (bullets.length < 1) throw new Error("LLM returned no valid bullet points");

    return bullets;
  } catch (err) {
    console.error("[REALM360] LLM rationale error:", err.message);
    // Graceful fallback — return the engine's own trigger strings (always populated)
    return riskObject.triggers.slice(0, 3);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// INPUT VALIDATION
// ─────────────────────────────────────────────────────────────────────────────
function validateInputs(body) {
  const errors = {};
  if (!body.origin?.trim())        errors.origin        = "Origin is required.";
  if (!body.destination?.trim())   errors.destination   = "Destination is required.";

  const dep = parseFloat(body.departureHours);
  if (isNaN(dep) || dep < 0)       errors.departureHours = "Departure hours must be a number ≥ 0.";

  const dl = parseFloat(body.deadlineHours);
  if (isNaN(dl)  || dl < 0)        errors.deadlineHours  = "Deadline hours must be a number ≥ 0.";

  const validRoadTypes = ["Sealed", "Partially Unsealed", "Unsealed"];
  if (!validRoadTypes.includes(body.roadType))
    errors.roadType = `roadType must be one of: ${validRoadTypes.join(", ")}.`;

  return errors;
}

// ─────────────────────────────────────────────────────────────────────────────
// ROUTE HANDLER — POST /api/assess
// ─────────────────────────────────────────────────────────────────────────────
export async function POST(request) {
  try {
    const body = await request.json();

    // 1. Validate
    const validationErrors = validateInputs(body);
    if (Object.keys(validationErrors).length > 0) {
      return NextResponse.json(
        { success: false, errors: validationErrors },
        { status: 422 }
      );
    }

    // 2. Normalise inputs (prevent type issues from form strings)
    const inputs = {
      origin:             String(body.origin).trim(),
      destination:        String(body.destination).trim(),
      livestockType:      String(body.livestockType  ?? "Cattle (Standard)"),
      mobRisk:            String(body.mobRisk         ?? "Standard"),
      departureHours:     parseFloat(body.departureHours),
      deadlineHours:      parseFloat(body.deadlineHours),
      roadType:           String(body.roadType),
      transportConfirmed: Boolean(body.transportConfirmed),
      nlisConfirmed:      Boolean(body.nlisConfirmed),
    };

    // ── [ADDED] STEP 3 — WEATHER RESOLUTION ─────────────────────────────────
    // If the frontend sent isDemoWeatherOverride: true, bypass the live
    // Open-Meteo call entirely and inject the deterministic demo weather object.
    // This ensures Scenario B always produces the documented REROUTE output,
    // regardless of actual real-world weather at the coordinates.
    //
    // For all other requests (flag absent or false), the live API pipeline runs
    // as normal — no change to production behaviour.
    // ─────────────────────────────────────────────────────────────────────────
    let weather;
    if (body.isDemoWeatherOverride === true) {
      // Demo path — deterministic, no network call
      weather = DEMO_WEATHER_OVERRIDE;
      console.log("[REALM360] Demo weather override active — skipping Open-Meteo.");
    } else {
      // Live path — real Open-Meteo API call (unchanged from original)
      const coords = parseCoords(inputs.origin);
      weather = await fetchWeather(coords.lat, coords.lon);
    }

    // 4. Run the six-overlay risk engine
    const riskObject = calculateRisk(inputs, weather);

    // 5. Generate LLM rationale (falls back gracefully)
    const rationale = await generateRationale(riskObject, inputs);

    // 6. Return complete assessment to client
    return NextResponse.json({
      success:    true,
      assessment: {
        ...riskObject,
        rationale, // 3 plain-English bullet points
      },
    });
  } catch (err) {
    console.error("[REALM360] Unhandled error in /api/assess:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error. Please try again." },
      { status: 500 }
    );
  }
}

// Reject non-POST methods cleanly
export async function GET() {
  return NextResponse.json(
    { error: "Method not allowed. Use POST." },
    { status: 405 }
  );
}
