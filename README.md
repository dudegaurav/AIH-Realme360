# REALM360 Livestock Movement Risk Engine (MVP)

An AI-powered operational decision intelligence tool designed for Australian pastoral producers to assess financial, logistical, and regulatory compliance risk before moving livestock from property to processor.

Developed as a Progressive Web Application (PWA) under the **Practera Capstone Program 2026**, REALM360 transitions transport planning from reactive record-keeping to proactive, data-informed risk mitigation.

---

## 🚀 System Architecture: Signal → Decision → Action

REALM360 implements a strict, proprietary operational pipeline processing telemetry inputs into deterministic outcomes:

1. **SIGNAL (Telemetry Inputs):** Captures 7 critical field variables (Origin/Destination coordinates, breed selection, operational deadliness, worst road segment, contractor confirmation, and NLIS compliance statuses).
2. **DECISION (Algorithmic Core):** Executes a server-side, 6-overlay deterministic risk scoring engine alongside an honest, sequential confidence degradation model.
3. **ACTION (Operational Advice):** Maps data states directly into definitive operational commands (`GO`, `DELAY`, `REROUTE`, `NOTIFY PROCESSOR`, `HOLD + ESCALATE`, `COMPLIANCE FIRST`) paired with low-latency LLM rationale strings.

---

## 🛠 Technology Stack

The system utilizes an enterprise, highly scalable, and zero-idle-cost serverless architecture:

*   **Frontend Framework:** Next.js 14 (React) utilizing the App Router for fast Server-Side Rendering (SSR).
*   **Styling & UI:** Tailwind CSS v3 configured with custom high-contrast palettes (`#1B3A2D` Forest Green branding) for extreme outdoor field readability under high sunlight.
*   **Backend Runtime:** Node.js serverless functions running on the Vercel Edge Network.
*   **AI Inference Layer:** Groq LPU Inference Engine executing `llama3-70b-8192` via an OpenAI SDK-compatible interface for sub-second, plain-English rationale generation.
*   **Environmental Data Link:** Open-Meteo API for real-time 48-hour localized rainfall and max temperature coordinates scraping without explicit key exposure or commercial SLA overhead.

---

## ⚙️ Core Mathematical Logic & Risk Overlays

The backend engine processes non-compliance exposures and transit hazards sequentially:

*   **Overlay 1 (Compliance Hard-Stop):** If `nlisConfirmed` is `false`, the system instantly clamps the Total Risk Score to `100/100`, sets the action code to `COMPLIANCE_FIRST`, and flags mandatory human review—overriding all environmental data inputs.
*   **Overlay 2 (Weather + Route Compound):** Baseline penalties accumulate at `+5 points` per 10mm of forecast rain. If rain triggers over an unsealed or partially unsealed road section, an additional `+30 point` penalty triggers and system confidence decays by `10%`.
*   **Overlay 3 (Animal Welfare Vulnerability):** High-risk mobs (pregnant, recently weaned, heat-sensitive Brahman types) incur `+25 points` and a `5%` confidence degradation.
*   **Overlay 4 (Logistical Urgency Constraints):** Fixed delivery deadlines falling within 24 hours add `+15 points` to account for structural flexibility compression.
*   **Overlay 5 (Timing Pressure Drop):** Departure scheduled under 6 hours with a baseline risk score exceeding 40 points adds `+10 points` and penalizes confidence by `5%`.
*   **Compound Uncertainty Trigger:** If 3 or more total risk overlays fire concurrently, a fallback penalty of `-5%` confidence is stripped to model operational volatility transparently.

---

## 📦 Getting Started & Local Development

### Prerequisites
Ensure you have Node.js 18+ or 20 LTS installed locally on your development system.

### 1. Clone & Install Dependencies
```bash
git clone <your-repository-url>
cd realm360-app
npm install
```
### 2. Configure Local Environment Variables
Create a `.env.local` file in the root directory of the project and paste your credentials:

```env
GROQ_BASE_URL=[https://api.groq.com/openai/v1](https://api.groq.com/openai/v1)
GROQ_API_KEY=gsk_your_secret_api_key_here
LLM_MODEL=llama3-70b-8192
```
## 3. Spin Up Development Server

Run the development server:

```bash
npm run dev
```

Open <http://localhost:3000> in your web browser to test form telemetry locally.

---

# 🌐 Production Cloud Deployment (Vercel)

The system relies fully on server-side key isolation. To deploy mutations securely from your command-line interface (CLI):

### Push Production Infrastructure Upgrades

```bash
npx vercel --prod
```

### Dashboard Key Mapping

Ensure the following environment variables are correctly provisioned in your Vercel Project Settings and explicitly mapped to the **Production** target environment:

- `GROQ_BASE_URL`
- `GROQ_API_KEY`
- `LLM_MODEL`

---

# 🔒 Security, Trust & Compliance

### Data Minimization

No personal or producer tracking parameters are persisted statefully beyond the active session without formal cryptographic consent.

### Strict Server Isolation

API tokens, Groq configurations, and calculations execute natively within protected cloud runtime functions. Frontend surfaces are restricted strictly to parameter collection and asset rendering.

### Legal Framing

System recommendation strings are generated defensively and explicitly framed as advisory frameworks. Final movement authorities remain entirely under human oversight.

Data configurations comply with:

- Australian Privacy Act 1988
- Australian Privacy Principles (APP)
