"use client";

// app/page.js
// REALM360 Livestock Movement Risk Engine — Frontend
//
// Responsibilities:
//   - Capture 7-field movement parameters
//   - POST to /api/assess (single fetch call)
//   - Display Risk Status Banner, Recommended Action, Confidence Level above the fold
//   - Display AI Rationale (3 bullets) below banner
//   - No charts, no dashboards, no inline styles
//
// Requires in tailwind.config.js → theme.extend.colors:
//   forest: { DEFAULT: '#1B3A2D', mid: '#234D3C', light: '#2E6B52' }

import { useState, useRef } from "react";

// ─────────────────────────────────────────────────────────────────────────────
// DEMO SCENARIOS — exact client test cases
// ─────────────────────────────────────────────────────────────────────────────
const SCENARIOS = [
  {
    name: "Scenario A: Low Risk (GO)",
    data: {
      origin: "-23.44, 144.25",
      destination: "Roma Processor",
      livestockType: "Cattle (Standard)",
      mobRisk: "Standard",
      departureHours: 48,
      deadlineHours: 72,
      roadType: "Sealed",
      transportConfirmed: true,
      nlisConfirmed: true,
    },
  },
  {
    name: "Scenario B: High Weather Risk (DELAY/REROUTE)",
    data: {
      origin: "-23.44, 144.25",
      destination: "Roma Processor",
      livestockType: "Cattle (Standard)",
      mobRisk: "Standard",
      departureHours: 12,
      deadlineHours: 18,
      roadType: "Partially Unsealed",
      transportConfirmed: true,
      nlisConfirmed: true,
    },
  },
  {
    name: "Scenario C: Critical Compliance (COMPLIANCE FIRST)",
    data: {
      origin: "-23.44, 144.25",
      destination: "Roma Processor",
      livestockType: "Cattle (Standard)",
      mobRisk: "Standard",
      departureHours: 4,
      deadlineHours: 12,
      roadType: "Sealed",
      transportConfirmed: true,
      nlisConfirmed: false,
    },
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// ACTION DISPLAY CONFIG
// Maps action codes from the API to all display properties
// ─────────────────────────────────────────────────────────────────────────────
const ACTION_CONFIG = {
  GO: {
    bannerBg:      "bg-green-600",
    bannerBorder:  "border-green-500",
    badgeBg:       "bg-green-700",
    badgeText:     "GO",
    classification:"LOW RISK",
    tagline:       "Conditions are acceptable. Proceed with movement as planned.",
    detail:        "Keep your NLIS transfer records accessible during transport. Check road conditions again if weather changes before departure.",
    icon:          "✓",
    nextSteps: [
      "Move as planned — conditions are acceptable across all overlays.",
      "Keep your NLIS transfer records accessible during transport.",
      "Monitor weather if departure is more than 12 hours away and reassess.",
    ],
  },
  DELAY: {
    bannerBg:      "bg-amber-500",
    bannerBorder:  "border-amber-400",
    badgeBg:       "bg-amber-600",
    badgeText:     "DELAY",
    classification:"MODERATE RISK",
    tagline:       "Delay departure and reassess conditions before loading.",
    detail:        "Reschedule departure. Notify your processor of the adjusted ETA and reassess before loading.",
    icon:          "⏸",
    nextSteps: [
      "Reschedule departure — notify processor of adjusted ETA.",
      "Reassess in the risk engine when the weather forecast updates (check in 6–12 hours).",
      "Document your decision and the conditions at time of assessment.",
    ],
  },
  REROUTE: {
    bannerBg:      "bg-amber-500",
    bannerBorder:  "border-amber-400",
    badgeBg:       "bg-amber-600",
    badgeText:     "REROUTE",
    classification:"MODERATE–HIGH RISK",
    tagline:       "Avoid unsealed sections. Use sealed route alternative.",
    detail:        "Contact your transport operator with the alternate sealed route. Allow extra travel time for the detour.",
    icon:          "↩",
    nextSteps: [
      "Contact your transport operator with the alternate sealed route before loading.",
      "Allow extra travel time for the detour and advise processor of revised ETA.",
      "Document the route change and reason for compliance records.",
    ],
  },
  NOTIFY_PROCESSOR: {
    bannerBg:      "bg-amber-500",
    bannerBorder:  "border-amber-400",
    badgeBg:       "bg-amber-600",
    badgeText:     "NOTIFY",
    classification:"ACTION REQUIRED",
    tagline:       "Contact your processor now to advise of current risk conditions.",
    detail:        "Call processor. Reference your contract clause for risk conditions. Log the call time and operator name.",
    icon:          "📞",
    nextSteps: [
      "Call processor now — advise of current risk conditions before departure.",
      "Reference your contract clause and log call time and operator name.",
      "Document this assessment output as evidence of due diligence.",
    ],
  },
  HOLD_ESCALATE: {
    bannerBg:      "bg-red-600",
    bannerBorder:  "border-red-500",
    badgeBg:       "bg-red-700",
    badgeText:     "HOLD",
    classification:"HIGH / CRITICAL RISK",
    tagline:       "Do not load stock. Escalate to Fleet Manager for manual review.",
    detail:        "Do not load. Contact your Fleet Manager immediately. Hold livestock in home paddock until manual review is complete.",
    icon:          "⛔",
    nextSteps: [
      "Do not load stock — hold livestock in home paddock.",
      "Contact your Fleet Manager immediately for manual review.",
      "Document this assessment output for compliance and insurance records.",
    ],
  },
  COMPLIANCE_FIRST: {
    bannerBg:      "bg-red-700",
    bannerBorder:  "border-red-600",
    badgeBg:       "bg-red-800",
    badgeText:     "BLOCKED",
    classification:"COMPLIANCE STOP",
    tagline:       "NLIS transfer records incomplete. Movement is not permitted.",
    detail:        "Contact Local Land Services. Complete NLIS transfer in the national database. Do NOT move stock until records are confirmed.",
    icon:          "🚫",
    nextSteps: [
      "Do NOT move stock — NLIS records must be completed first.",
      "Contact Local Land Services to complete NLIS transfer in the national database.",
      "Do not load until records are confirmed — this is a legal requirement.",
    ],
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// FIELD DEFAULTS
// ─────────────────────────────────────────────────────────────────────────────
const EMPTY_FORM = {
  origin:             "",
  destination:        "",
  livestockType:      "Cattle (Standard)",
  mobRisk:            "Standard",
  departureHours:     "",
  deadlineHours:      "",
  roadType:           "Sealed",
  transportConfirmed: true,
  nlisConfirmed:      true,
};

// ─────────────────────────────────────────────────────────────────────────────
// LOADING MESSAGES — cycles during the API call
// ─────────────────────────────────────────────────────────────────────────────
const LOADING_STEPS = [
  "Connecting to Open-Meteo weather API…",
  "Running 6-overlay risk engine…",
  "Calculating confidence level…",
  "Generating AI rationale via Groq…",
];

// ─────────────────────────────────────────────────────────────────────────────
// TOGGLE COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
function Toggle({ checked, onChange, label, sublabel, hardStop = false }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-[#D6E4D6] last:border-b-0">
      <div className="flex-1 pr-4">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-gray-800">{label}</span>
          {hardStop && !checked && (
            <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
              ⚠ HARD STOP
            </span>
          )}
        </div>
        {sublabel && (
          <p className="text-xs text-[#5C6E5C] mt-0.5">{sublabel}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`
          relative inline-flex h-7 w-12 flex-shrink-0 cursor-pointer rounded-full
          border-2 border-transparent transition-colors duration-200 ease-in-out
          focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2
          ${checked ? "bg-green-600" : "bg-gray-300"}
        `}
      >
        <span
          className={`
            pointer-events-none inline-block h-6 w-6 transform rounded-full
            bg-white shadow-md ring-0 transition duration-200 ease-in-out
            ${checked ? "translate-x-5" : "translate-x-0"}
          `}
        />
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PILL SELECTOR COMPONENT (radio-style buttons)
// ─────────────────────────────────────────────────────────────────────────────
function PillSelector({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`
            px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all duration-150
            focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1
            ${value === opt.value
              ? `${opt.activeBg} ${opt.activeText} border-transparent shadow-sm`
              : "bg-[#F9FBF9] text-[#5C6E5C] border-[#D6E4D6] hover:border-[#5C6E5C]"
            }
          `}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CONFIDENCE BAR COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
function ConfidenceBar({ confidence }) {
  const barColor =
    confidence >= 80 ? "bg-green-300"
    : confidence >= 60 ? "bg-amber-300"
    : "bg-red-300";

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-white/80 text-xs font-semibold uppercase tracking-wider">
          Confidence Level
        </span>
        <span className="text-white font-bold text-sm">{confidence}%</span>
      </div>
      <div className="h-1.5 w-full bg-white/20 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ${barColor}`}
          style={{ width: `${confidence}%` }}
        />
      </div>
      {confidence < 80 && (
        <p className="text-white/70 text-xs mt-1.5">
          ⚠ Low confidence — manual review recommended
        </p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PAGE COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
export default function RiskEnginePage() {
  const [form, setForm]               = useState(EMPTY_FORM);
  const [result, setResult]           = useState(null);   // assessment from API
  const [loadingStep, setLoadingStep] = useState(0);
  const [isLoading, setIsLoading]     = useState(false);
  const [apiError, setApiError]       = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [selectedScenario, setSelectedScenario] = useState("");

  const resultRef = useRef(null);
  const loadingInterval = useRef(null);

  // ── Form field updater ──────────────────────────────────────────────────────
  const setField = (key, value) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  // ── Scenario loader ─────────────────────────────────────────────────────────
// ── Scenario loader ─────────────────────────────────────────────────────────
  function loadScenario(idx) {
    if (idx === "") {
      setForm(EMPTY_FORM);
      setSelectedScenario("");
      setResult(null);
      setApiError(null);
      setFieldErrors({});
      return;
    }
    const scenario = SCENARIOS[parseInt(idx, 10)];
    if (!scenario) return;
    setForm({ ...scenario.data });
    setSelectedScenario(idx);
    setResult(null);
    setApiError(null);
    setFieldErrors({});
  }

  // ── Client-side validation ──────────────────────────────────────────────────
  function validate() {
    const errors = {};
    if (!form.origin.trim())       errors.origin       = "Origin is required.";
    if (!form.destination.trim())  errors.destination  = "Destination is required.";
    if (form.departureHours === "" || isNaN(Number(form.departureHours)) || Number(form.departureHours) < 0)
      errors.departureHours = "Enter a valid number of hours (≥ 0).";
    if (form.deadlineHours === "" || isNaN(Number(form.deadlineHours)) || Number(form.deadlineHours) < 0)
      errors.deadlineHours = "Enter a valid number of hours (≥ 0).";
    return errors;
  }

  // ── Submit handler — single POST to /api/assess ─────────────────────────────
  async function handleAssess() {
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setApiError(null);
    setResult(null);
    setIsLoading(true);
    setLoadingStep(0);

    // Cycle loading messages while waiting
    let step = 0;
    loadingInterval.current = setInterval(() => {
      step = (step + 1) % LOADING_STEPS.length;
      setLoadingStep(step);
    }, 900);

    try {
	  const res = await fetch("/api/assess", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          ...form,
          departureHours: Number(form.departureHours),
          deadlineHours:  Number(form.deadlineHours),
          isDemoWeatherOverride: String(selectedScenario) === "1"
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(
          json.errors
            ? Object.values(json.errors).join(" ")
            : json.error || "Assessment failed. Please try again."
        );
      }

      setResult(json.assessment);

      // Scroll to results after render
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);

    } catch (err) {
      setApiError(err.message);
    } finally {
      clearInterval(loadingInterval.current);
      setIsLoading(false);
    }
  }

  const cfg = result ? ACTION_CONFIG[result.action] ?? ACTION_CONFIG.HOLD_ESCALATE : null;

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#F4F6F4] font-['DM_Sans',_'Helvetica_Neue',_sans-serif]">

      {/* ── Load DM Sans from Google Fonts ── */}
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700;9..40,800&display=swap');`}</style>

      {/* ── MAX-WIDTH CONTAINER — mobile-first, centred on larger screens ── */}
      <div className="mx-auto max-w-[430px] min-h-screen flex flex-col">

        {/* ════════════════════════════════════════════════════════════════
            STICKY HEADER
        ════════════════════════════════════════════════════════════════ */}
        <header className="sticky top-0 z-50 shadow-lg" style={{ backgroundColor: "#1B3A2D" }}>
          <div className="flex items-center gap-3 px-4 pt-3.5 pb-3">

            {/* Logo mark */}
            <div className="flex-shrink-0 w-9 h-9 bg-green-500 rounded-lg flex items-center justify-center">
              <span className="text-white font-extrabold text-base leading-none">R</span>
            </div>

            {/* Brand */}
            <div className="flex-1 min-w-0">
              <p className="text-white font-bold text-[17px] leading-tight tracking-tight">REALM360</p>
              <p className="text-white/50 text-[10px] font-semibold uppercase tracking-[0.12em]">
                Livestock Risk Engine · MVP
              </p>
            </div>

            {/* Active result badge in header */}
            {result && cfg && (
              <span className={`flex-shrink-0 text-white text-[10px] font-bold uppercase tracking-[0.1em] px-2.5 py-1 rounded-full ${cfg.badgeBg}`}>
                {cfg.badgeText}
              </span>
            )}
          </div>

          {/* Brand accent stripe */}
          <div className="h-[3px] bg-green-500" />
        </header>

        {/* ════════════════════════════════════════════════════════════════
            SCROLLABLE BODY
        ════════════════════════════════════════════════════════════════ */}
        <main className="flex-1 pb-10">

          {/* ── LOADING STATE ──────────────────────────────────────────────── */}
          {isLoading && (
            <div
              className="mx-3 mt-3 rounded-xl px-4 py-6 text-center"
              style={{ backgroundColor: "#1B3A2D" }}
            >
              {/* Spinner */}
              <div className="flex justify-center mb-3">
                <div className="w-8 h-8 border-[3px] border-white/20 border-t-white rounded-full animate-spin" />
              </div>
              <p className="text-white/80 text-[13px] font-medium">
                {LOADING_STEPS[loadingStep]}
              </p>
              <p className="text-white/40 text-[11px] mt-1 uppercase tracking-wider">
                Signal → Decision → Action
              </p>
            </div>
          )}

          {/* ── API ERROR ──────────────────────────────────────────────────── */}
          {apiError && !isLoading && (
            <div className="mx-3 mt-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              <p className="text-red-700 font-semibold text-sm">Assessment Error</p>
              <p className="text-red-600 text-xs mt-1">{apiError}</p>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════
              RESULTS — only shown after a successful API response
          ════════════════════════════════════════════════════════════════ */}
          {result && cfg && !isLoading && (
            <div ref={resultRef} className="animate-[fadeIn_0.35s_ease_forwards]">

              {/* ── ZONE 1 — RISK STATUS BANNER (above the fold) ───────────── */}
              <div className={`${cfg.bannerBg} px-4 pt-5 pb-4`}>

                {/* Badge row */}
                <div className="flex items-center gap-2 mb-2">
                  <span className={`${cfg.badgeBg} text-white text-[10px] font-bold uppercase tracking-[0.12em] px-2.5 py-1 rounded-full`}>
                    {cfg.badgeText}
                  </span>
                  <span className="text-white/60 text-[10px] font-semibold uppercase tracking-wider">
                    Risk Assessment
                  </span>
                </div>

                {/* Classification heading */}
                <h1 className="text-white font-extrabold text-[26px] leading-tight tracking-tight">
                  {cfg.classification}
                </h1>

                {/* Score ring + confidence bar */}
                <div className="flex items-start gap-4 mt-3">

                  {/* Score ring */}
                  <div className="flex-shrink-0 w-[58px] h-[58px] rounded-full bg-white/15 border-2 border-white/35 flex flex-col items-center justify-center">
                    <span className="text-white font-extrabold text-xl leading-none">
                      {result.score}
                    </span>
                    <span className="text-white/65 text-[8px] font-bold uppercase tracking-[0.1em] mt-0.5">
                      Score
                    </span>
                  </div>

                  {/* Confidence bar */}
                  <div className="flex-1 pt-0.5">
                    <ConfidenceBar confidence={result.confidence} />
                  </div>
                </div>
              </div>

              {/* ── ZONE 2 — RECOMMENDED ACTION (above the fold) ──────────── */}
              <div className="mx-3 -mt-3 relative z-10 bg-white rounded-2xl shadow-md px-4 py-4">

                <p className="text-[#5C6E5C] text-[10px] font-bold uppercase tracking-[0.12em] mb-2">
                  ▶ Recommended Action
                </p>

                <p className="text-gray-900 font-bold text-[15px] leading-snug">
                  {cfg.tagline}
                </p>

                <p className="text-[#5C6E5C] text-[13px] leading-relaxed mt-2">
                  {cfg.detail}
                </p>

                {/* Human Review flag */}
                {result.humanReview && (
                  <div className="mt-3 flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
                    <span className="text-red-600 font-bold text-sm leading-none mt-px flex-shrink-0">⚑</span>
                    <p className="text-red-700 text-[12px] font-semibold leading-snug">
                      Human Review Required — do not proceed without Fleet Manager approval.
                    </p>
                  </div>
                )}
              </div>

              {/* ── ZONE 3 — WEATHER DATA CHIPS ───────────────────────────── */}
              {result.weather && (
                <div className="mx-3 mt-2.5 bg-white rounded-2xl shadow-sm px-4 py-3">
                  <p className="text-[#1B3A2D] text-[10px] font-bold uppercase tracking-[0.12em] mb-2.5">
                    ⛅ Live Weather Data
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 bg-[#F4F6F4] border border-[#D6E4D6] rounded-full px-3 py-1 text-[11px] font-semibold text-[#5C6E5C]">
                      💧 {Number(result.weather.rainMM ?? 0).toFixed(1)}mm forecast (48hr)
                    </span>
                    {result.weather.tempMax != null && (
                      <span className="inline-flex items-center gap-1.5 bg-[#F4F6F4] border border-[#D6E4D6] rounded-full px-3 py-1 text-[11px] font-semibold text-[#5C6E5C]">
                        🌡 {result.weather.tempMax}°C max
                      </span>
                    )}
                    {result.weather.apiError && (
                      <span className="inline-flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-full px-3 py-1 text-[11px] font-semibold text-amber-700">
                        ⚠ Weather API fallback used
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* ── ZONE 4 — AI RISK RATIONALE (3 bullets) ────────────────── */}
              <div className="mx-3 mt-2.5 bg-white rounded-2xl shadow-sm px-4 py-4">
                <p className="text-[#1B3A2D] text-[10px] font-bold uppercase tracking-[0.12em] mb-3">
                  📋 AI Risk Rationale
                </p>
                <ul className="space-y-2.5">
                  {(result.rationale ?? result.triggers ?? []).slice(0, 3).map((bullet, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span
                        className="flex-shrink-0 mt-[7px] w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: "#1B3A2D" }}
                      />
                      <span className="text-gray-800 text-[13px] leading-[1.55]">{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* ── ZONE 5 — OVERLAY BREAKDOWN ────────────────────────────── */}
              <div className="mx-3 mt-2.5 bg-white rounded-2xl shadow-sm px-4 py-4">
                <p className="text-[#1B3A2D] text-[10px] font-bold uppercase tracking-[0.12em] mb-3">
                  🔬 Overlay Breakdown — {result.overlaysFired} trigger{result.overlaysFired !== 1 ? "s" : ""} fired
                </p>
                <ul className="space-y-2">
                  {(result.triggers ?? []).map((t, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="flex-shrink-0 mt-[7px] w-1.5 h-1.5 rounded-full bg-amber-500" />
                      <span className="text-[#5C6E5C] text-[12px] leading-[1.5]">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* ── ZONE 6 — PRODUCER NEXT STEPS ──────────────────────────── */}
              <div
                className={`mx-3 mt-2.5 rounded-2xl shadow-sm px-4 py-4 ${
                  result.action === "COMPLIANCE_FIRST" || result.action === "HOLD_ESCALATE"
                    ? "bg-red-50 border border-red-100"
                    : result.action === "GO"
                    ? "bg-green-50 border border-green-100"
                    : "bg-amber-50 border border-amber-100"
                }`}
              >
                <p className="text-[#1B3A2D] text-[10px] font-bold uppercase tracking-[0.12em] mb-3">
                  {result.action === "COMPLIANCE_FIRST" || result.action === "HOLD_ESCALATE"
                    ? "⛔ "
                    : result.action === "GO"
                    ? "✅ "
                    : "⚠ "}
                  Producer Next Steps
                </p>
                <ul className="space-y-2.5">
                  {cfg.nextSteps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span
                        className={`flex-shrink-0 mt-[7px] w-1.5 h-1.5 rounded-full ${
                          result.action === "COMPLIANCE_FIRST" || result.action === "HOLD_ESCALATE"
                            ? "bg-red-500"
                            : result.action === "GO"
                            ? "bg-green-600"
                            : "bg-amber-500"
                        }`}
                      />
                      <span className="text-gray-800 text-[13px] leading-[1.55]">{step}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Re-assess prompt */}
              <p className="text-center text-[#5C6E5C] text-[11px] mt-4 mb-1">
                Adjust parameters below and re-run to update assessment
              </p>
            </div>
          )}

          {/* ════════════════════════════════════════════════════════════════
              INPUT FORM
          ════════════════════════════════════════════════════════════════ */}
          <div className="px-3 mt-3 space-y-3">

            {/* ── DEMO QUICK LOAD ──────────────────────────────────────────── */}
            <div className="bg-white rounded-2xl shadow-sm px-4 py-3.5">
              <p className="text-[#5C6E5C] text-[10px] font-bold uppercase tracking-[0.12em] mb-2">
                ⚡ Demo Quick Load
              </p>
              <div className="relative">
				<select
                  value={selectedScenario}
                  onChange={(e) => loadScenario(e.target.value)}
                  className="
                    w-full appearance-none bg-[#F9FBF9] border border-[#D6E4D6]
                    rounded-lg px-3 py-2.5 pr-8 text-[13px] font-medium text-gray-800
                    focus:outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/20
                  "
                >
                  <option value="">— Clear Scenario / Manual Input —</option>
                  {SCENARIOS.map((sc, i) => (
                    <option key={i} value={i}>{sc.name}</option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#5C6E5C] text-xs">▾</span>
              </div>
            </div>

            {/* ── MOVEMENT PARAMETERS FORM ─────────────────────────────────── */}
            <div className="bg-white rounded-2xl shadow-sm px-4 py-4">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.12em] mb-4"
                style={{ color: "#1B3A2D" }}
              >
                🗂 Movement Parameters
              </p>

              {/* Field 1 — Origin */}
              <div className="mb-3.5">
                <label className="block text-[#5C6E5C] text-[11px] font-semibold tracking-wide mb-1.5">
                  Origin (lat, lon)
                </label>
                <input
                  type="text"
                  value={form.origin}
                  onChange={(e) => setField("origin", e.target.value)}
                  placeholder="-23.44, 144.25"
                  className={`
                    w-full bg-[#F9FBF9] rounded-lg px-3 py-2.5 text-[13px] font-medium text-gray-800
                    border focus:outline-none focus:ring-2 focus:ring-green-600/20
                    ${fieldErrors.origin
                      ? "border-red-400 focus:border-red-500"
                      : "border-[#D6E4D6] focus:border-green-600"
                    }
                  `}
                />
                {fieldErrors.origin && (
                  <p className="text-red-500 text-[11px] mt-1">{fieldErrors.origin}</p>
                )}
              </div>

              {/* Field 2 — Destination */}
              <div className="mb-3.5">
                <label className="block text-[#5C6E5C] text-[11px] font-semibold tracking-wide mb-1.5">
                  Destination
                </label>
                <input
                  type="text"
                  value={form.destination}
                  onChange={(e) => setField("destination", e.target.value)}
                  placeholder="Roma Processor, Dalby Feedlot…"
                  className={`
                    w-full bg-[#F9FBF9] rounded-lg px-3 py-2.5 text-[13px] font-medium text-gray-800
                    border focus:outline-none focus:ring-2 focus:ring-green-600/20
                    ${fieldErrors.destination
                      ? "border-red-400 focus:border-red-500"
                      : "border-[#D6E4D6] focus:border-green-600"
                    }
                  `}
                />
                {fieldErrors.destination && (
                  <p className="text-red-500 text-[11px] mt-1">{fieldErrors.destination}</p>
                )}
              </div>

              {/* Field 3 — Livestock Type */}
              <div className="mb-3.5">
                <label className="block text-[#5C6E5C] text-[11px] font-semibold tracking-wide mb-1.5">
                  Livestock Type
                </label>
                <div className="relative">
                  <select
                    value={form.livestockType}
                    onChange={(e) => setField("livestockType", e.target.value)}
                    className="
                      w-full appearance-none bg-[#F9FBF9] border border-[#D6E4D6]
                      rounded-lg px-3 py-2.5 pr-8 text-[13px] font-medium text-gray-800
                      focus:outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/20
                    "
                  >
                    <option>Cattle (Standard)</option>
                    <option>Cattle (Brahman / Heat-Sensitive)</option>
                    <option>Sheep</option>
                    <option>Goats</option>
                    <option>Mixed Mob</option>
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#5C6E5C] text-xs">▾</span>
                </div>
              </div>

              {/* Field 4 — Mob Risk Classification */}
              <div className="mb-3.5">
                <label className="block text-[#5C6E5C] text-[11px] font-semibold tracking-wide mb-1.5">
                  Mob Risk Classification
                </label>
                <PillSelector
                  value={form.mobRisk}
                  onChange={(v) => setField("mobRisk", v)}
                  options={[
                    {
                      value:     "Standard",
                      label:     "✓ Standard",
                      activeBg:  "bg-green-600",
                      activeText:"text-white",
                    },
                    {
                      value:     "High-Risk",
                      label:     "⚠ High-Risk",
                      activeBg:  "bg-red-600",
                      activeText:"text-white",
                    },
                  ]}
                />
              </div>

              {/* Field 5 — Time Windows */}
              <div className="mb-3.5">
                <label className="block text-[#5C6E5C] text-[11px] font-semibold tracking-wide mb-1.5">
                  Time Windows (hours from now)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[#5C6E5C] text-[10px] font-medium mb-1">
                      Departure in (hrs)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={form.departureHours}
                      onChange={(e) => setField("departureHours", e.target.value)}
                      placeholder="e.g. 4"
                      className={`
                        w-full bg-[#F9FBF9] rounded-lg px-3 py-2.5 text-[13px] font-medium text-gray-800
                        border focus:outline-none focus:ring-2 focus:ring-green-600/20
                        ${fieldErrors.departureHours
                          ? "border-red-400 focus:border-red-500"
                          : "border-[#D6E4D6] focus:border-green-600"
                        }
                      `}
                    />
                    {fieldErrors.departureHours && (
                      <p className="text-red-500 text-[10px] mt-1">{fieldErrors.departureHours}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[#5C6E5C] text-[10px] font-medium mb-1">
                      Deadline in (hrs)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={form.deadlineHours}
                      onChange={(e) => setField("deadlineHours", e.target.value)}
                      placeholder="e.g. 24"
                      className={`
                        w-full bg-[#F9FBF9] rounded-lg px-3 py-2.5 text-[13px] font-medium text-gray-800
                        border focus:outline-none focus:ring-2 focus:ring-green-600/20
                        ${fieldErrors.deadlineHours
                          ? "border-red-400 focus:border-red-500"
                          : "border-[#D6E4D6] focus:border-green-600"
                        }
                      `}
                    />
                    {fieldErrors.deadlineHours && (
                      <p className="text-red-500 text-[10px] mt-1">{fieldErrors.deadlineHours}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Field 6 — Road Type */}
              <div className="mb-3.5">
                <label className="block text-[#5C6E5C] text-[11px] font-semibold tracking-wide mb-1.5">
                  Worst Road Section on Route
                </label>
                <PillSelector
                  value={form.roadType}
                  onChange={(v) => setField("roadType", v)}
                  options={[
                    {
                      value:     "Sealed",
                      label:     "Sealed",
                      activeBg:  "bg-green-600",
                      activeText:"text-white",
                    },
                    {
                      value:     "Partially Unsealed",
                      label:     "Partially Unsealed",
                      activeBg:  "bg-amber-500",
                      activeText:"text-white",
                    },
                    {
                      value:     "Unsealed",
                      label:     "Unsealed",
                      activeBg:  "bg-red-600",
                      activeText:"text-white",
                    },
                  ]}
                />
              </div>

              {/* Fields 7a & 7b — Toggles */}
              <div className="mb-1">
                <label className="block text-[#5C6E5C] text-[11px] font-semibold tracking-wide mb-1">
                  Confirmation Status
                </label>
                <Toggle
                  checked={form.transportConfirmed}
                  onChange={(v) => setField("transportConfirmed", v)}
                  label="Transport Confirmed"
                  sublabel="Contractor availability verified"
                />
                <Toggle
                  checked={form.nlisConfirmed}
                  onChange={(v) => setField("nlisConfirmed", v)}
                  label="NLIS Records Confirmed"
                  sublabel="Transfer records in order"
                  hardStop
                />
              </div>

              {/* ── SUBMIT BUTTON ──────────────────────────────────────────── */}
              <button
                type="button"
                onClick={handleAssess}
                disabled={isLoading}
                className="
                  mt-5 w-full flex items-center justify-center gap-2.5
                  text-white font-bold text-[15px] tracking-wide
                  py-4 rounded-xl transition-all duration-200
                  focus:outline-none focus:ring-4 focus:ring-green-600/30
                  disabled:opacity-60 disabled:cursor-not-allowed
                "
                style={{ backgroundColor: isLoading ? "#5C6E5C" : "#1B3A2D" }}
              >
                {isLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Assessing…</span>
                  </>
                ) : (
                  <>
                    <span>Run Risk Assessment</span>
                    <span className="text-green-400 font-black">→</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* ── FOOTER ────────────────────────────────────────────────────── */}
          <p className="text-center text-[#5C6E5C] text-[10px] font-semibold uppercase tracking-[0.1em] mt-6 pb-2">
            REALM360 OS · Signal → Decision → Action · MVP v0.4
          </p>

        </main>
      </div>

      {/* Keyframe for result fade-in */}
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
