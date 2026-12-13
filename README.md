<div align="center">

<!-- Animated Hero Banner SVG -->
<img src="./docs/demos/hero-banner.svg" alt="SkillBridge Animated Hero Banner" width="100%" />

<br/><br/>

<!-- Animated Typing Tagline -->
<a href="https://github.com/Amank326/SkillBridge">
  <img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=700&size=22&duration=2800&pause=900&color=4F46E5&center=true&vCenter=true&width=780&lines=🔍+Smart+AI+Keyword+Search+→+Right+Expert+Instantly;🗺️+GeoJSON+%24near+Radius+Discovery+%26+Live+Leaflet+Maps;⚡+Emergency+Filter+%2B+1-Click+Quick+Book+%2B+Time-Slot+Scheduler;🛡️+Escrow+%26+Cash+Workflow+%2B+4-Digit+Start+OTP+Verification;🧾+One-Click+jsPDF+Invoices+%26+Real-Time+Socket.io+Chat" alt="Typing SVG" />
</a>

<br/>

<!-- Tech Stack & Project Stickers / Badges -->
[![GitHub Stars](https://img.shields.io/github/stars/Amank326/SkillBridge?style=for-the-badge&logo=github&color=4F46E5)](https://github.com/Amank326/SkillBridge/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge&logo=open-source-initiative&logoColor=white)](./LICENSE)
[![Docker Ready](https://img.shields.io/badge/Docker-Container_Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)](#-docker--container-deployment)
[![Vercel Ready](https://img.shields.io/badge/Vercel-Serverless_Configured-000000?style=for-the-badge&logo=vercel&logoColor=white)](#-vercel--render-public-deployment)

<br/>

![MongoDB](https://img.shields.io/badge/MongoDB_GeoJSON-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![React 18](https://img.shields.io/badge/React_18_+_Vite-61DAFB?style=for-the-badge&logo=react&logoColor=0F172A)
![Node.js](https://img.shields.io/badge/Node.js_20-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Socket.io](https://img.shields.io/badge/Socket.io_Rooms-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
![Leaflet Maps](https://img.shields.io/badge/Leaflet_Maps-199900?style=for-the-badge&logo=leaflet&logoColor=white)
![jsPDF Invoices](https://img.shields.io/badge/jsPDF_Invoices-E11D48?style=for-the-badge&logo=adobeacrobatreader&logoColor=white)

</div>

---

## 🎬 Live Platform Walkthrough (Real App Capture)

<div align="center">

<img src="./docs/demos/skillbridge-walkthrough.gif" alt="SkillBridge Full-Stack Walkthrough GIF" width="92%" />

<br/><br/>

<img src="./docs/demos/architecture-flow.svg" alt="SkillBridge Real-Time End-to-End Flow" width="100%" />

</div>

---

## ✨ Why SkillBridge?

**SkillBridge** transforms hyper-local home service discovery into an end-to-end **verified, real-time, fraud-resistant marketplace** for **Customers**, **Service Providers**, and **Platform Admins**.

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧠 Smart Discovery & Maps</h3>
      <ul>
        <li>🔍 <b>AI-Driven Smart Search:</b> Searching everyday phrases like <code>"Fan repair"</code> or <code>"Pipe burst"</code> automatically maps to <code>Electrician</code> / <code>Plumber</code> in <a href="./backend/utils/smartSearch.js">smartSearch.js</a>.</li>
        <li>🚨 <b>Emergency Tagging & Filter:</b> Providers toggle emergency readiness; Customers filter online emergency pros sorted nearest-first.</li>
        <li>📅 <b>Availability Time-Slot Scheduler:</b> Providers set active hours (e.g., <code>9 AM - 6 PM</code>); booking modal & API enforce only open slots.</li>
        <li>⚡ <b>1-Click Quick Book:</b> Book a provider's earliest available slot in 1 click using saved Profile address & phone.</li>
        <li>🗺️ <b>Interactive Leaflet Map:</b> GeoJSON <code>2dsphere</code> <code>$near</code> radius filtering (5–50 km) with clickable provider pin popups.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🛡️ Trust, Finance & Live Chat</h3>
      <ul>
        <li>🔐 <b>Role-Based JWT & OTP Start Code:</b> 4-digit start code issued to Customer on Accept; Provider must verify it to start work.</li>
        <li>💵 <b>Escrow & Pay-by-Cash Options:</b> Choose <b>Online Escrow</b> (<code>Held_in_Escrow</code> → <code>Released</code>) or <b>Cash</b> (<code>Cash_Pending</code> → Provider marks <code>Paid</code>, locked against customer reverts).</li>
        <li>🧾 <b>Instant PDF Invoices:</b> Generate branded PDF receipts via <code>jspdf</code> & <code>jspdf-autotable</code> on completed/paid jobs.</li>
        <li>📊 <b>Transactions Dashboards:</b> Role-specific ledgers tracking Total Spent, Online vs Cash splits, and Platform Volume.</li>
        <li>💬 <b>WhatsApp-Style Live Chat:</b> Socket.io booking rooms (active during <code>Accepted</code> / <code>In Progress</code>, auto-locked <code>Read-only</code> on completion) + Admin dispute audit.</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    U["👥 Customer / Provider / Admin UI\nReact + Tailwind + Leaflet + jsPDF"] -->|REST + JWT| API["⚡ Express API Server\nAuth • Discovery • Bookings • Finance • Admin"]
    U <-->|WebSockets + Rooms| IO["🔔 Socket.io Real-Time Engine\nNotifications + booking:id Chat Rooms"]
    API --> SMART["🧠 Smart Search & Pricing\nKeyword Mapper • Surge • Distance"]
    API --> DB[("🍃 MongoDB\n2dsphere GeoJSON • Bookings\nMessages • Reviews • SearchLogs")]
    IO --> DB
```

---

## 👥 Role-Based Dashboards & Demo Accounts

| Role | Email | Password | Key Highlights |
| :--- | :--- | :--- | :--- |
| 🛠️ **Admin** | `admin@skillbridge.com` | `adminpassword` | **Rising Demand** 7-day search trends, Blue-Tick ID approval, Provider verification, Financial overview, Read-only Chat audit |
| 👤 **Customer** | `aarav@skillbridge.com` | `password123` | Smart search, Emergency filter, Leaflet map, **1-Click Quick Book**, OTP tracking, Cash/Escrow, PDF Invoice & Live Chat |
| ⚡ **Verified Provider** | `ramesh@skillbridge.com` | `password123` | **Emergency toggle**, Time-slot scheduler, 4-digit OTP job start, Cash Received approval, Earnings split (`Online` vs `Cash`) |
| ⏳ **Pending Provider** | `ananya@skillbridge.com` | `password123` | Stays hidden from search results until approved by Admin |

---

## 🚀 Quick Start (Local Development)

<details open>
<summary><b>Step-by-step installation, seeding & automated tests</b></summary>

```bash
# 1. Clone the repository
git clone https://github.com/Amank326/SkillBridge.git
cd SkillBridge

# 2. Install all dependencies (backend + frontend)
npm run install:all

# 3. Configure environment variables
cp backend/.env.example backend/.env
# Edit backend/.env with MONGO_URI and JWT_SECRET (or set USE_MEMORY_DB=true for instant demo)

# 4. Seed sample providers, bookings, reviews, chat messages & search trends
npm run seed

# 5. Run automated end-to-end integration test suite (8/8 passing)
npm test --prefix backend

# 6. Build frontend and launch full-stack production server on port 5000
npm run build
npm start
```

</details>

---

## 🐳 Docker & Container Deployment

Multi-stage `Dockerfile` + `docker-compose.yml` builds the React bundle and serves it directly from Express alongside MongoDB 7:

```bash
# Run full stack (App + MongoDB 7) locally in one command
docker compose up --build -d

# Or build standalone container image
docker build -t amank326/skillbridge:latest .

# Push to Docker Hub (requires: docker login)
docker push amank326/skillbridge:latest
```

---

## 🌐 Vercel & Render Public Deployment

### Option A: Render.com (Recommended for Socket.io WebSockets + Express)
1. Connect `https://github.com/Amank326/SkillBridge` as a Blueprint / Web Service using [render.yaml](./render.yaml).
2. Set Environment Variables:
   - `NODE_ENV=production`
   - `MONGO_URI=<your-mongodb-atlas-uri>`
   - `JWT_SECRET=<random-secret>`
   - `CLIENT_URL=<your-render-url>`
3. Build Command: `npm run build` | Start Command: `npm start`

### Option B: Vercel (`vercel.json` + `/api/index.js` Included)
1. Ensure you are authenticated (`vercel login`) and have a MongoDB Atlas URI.
2. Deploy cleanly from CLI:
   ```bash
   vercel --prod
   ```
3. Configure `MONGO_URI` and `JWT_SECRET` in Vercel Project Settings → Environment Variables. *(Note: Serverless functions serve all REST APIs & React UI; Socket.io persistent WebSockets require a stateful host like Render or Docker.)*

---

<details>
<summary><b>📡 Core API Endpoints & Database Models</b></summary>

| Domain | Endpoints |
| :--- | :--- |
| **Auth & Availability** | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/profile`, `PATCH /api/auth/availability`, `POST /api/auth/upload-govt-id`, `POST /api/auth/upgrade-pro` |
| **Discovery & Booking** | `GET /api/bookings/providers/nearby`, `GET /api/bookings/providers/:category`, `GET /api/bookings/provider-profile/:id`, `POST /api/bookings/book`, `POST /api/bookings/quick-book`, `GET /api/bookings/my-bookings`, `PUT /api/bookings/update-status/:id` |
| **Escrow, Cash & Finance** | `PUT /api/bookings/release-escrow/:id`, `PUT /api/bookings/mark-cash-received/:id`, `GET /api/bookings/transactions` |
| **Real-Time Chat** | `GET /api/chat/:bookingId`, `POST /api/chat/:bookingId`, `GET /api/chat/unread-counts` + Socket events `join_chat`, `send_message`, `receive_message` |
| **Reviews & Admin** | `POST /api/reviews/add`, `GET /api/admin/overview` (includes 7-day `risingDemand`), `PUT /api/admin/approve-provider/:id`, `PUT /api/admin/approve-identity/:id`, `DELETE /api/admin/users/:id` |

</details>

---

<div align="center">

<!-- Animated Footer Wave -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:1E1B4B,50:4F46E5,100:0EA5E9&height=120&section=footer&text=Built%20with%20%E2%9D%A4%EF%B8%8F%20by%20Aman%20Kumar%20Gupta&fontSize=18&fontColor=ffffff&fontAlignY=72" width="100%" />

</div>
