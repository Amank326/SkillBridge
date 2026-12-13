# SkillBridge — Local Service Provider Finder & Booking Platform

SkillBridge is a full-stack **MERN** platform connecting local customers with verified service professionals (Electricians, Plumbers, AC Repair, Tutors, Carpenters, Cleaners, Painters, Appliance Repair) featuring GeoJSON map discovery, Smart Category Search, Escrow & Cash payments, PDF invoice generation, and real-time Socket.io notifications and job chat.

---

## Tech Stack

- **Frontend:** React.js (Vite), Tailwind CSS, React Router, Axios, Lucide React, Framer Motion, Leaflet, jsPDF & `jspdf-autotable`, `i18next`, Socket.io Client
- **Backend:** Node.js, Express.js, Socket.io
- **Database:** MongoDB with Mongoose ODM (`2dsphere` GeoJSON indexing + in-memory fallback option for local demos)
- **Authentication:** JSON Web Tokens (JWT) + `bcryptjs` password hashing (`customer`, `provider`, `admin` roles)

---

## Core Modules & Features

### 1. Discovery, Maps & Smart Search
- **GeoJSON Radius Search & Interactive Leaflet Map:** Find verified, available providers within 5–50 km sorted by distance, Pro status, and rating score.
- **AI-Driven Smart Category Search:** Maps everyday problem phrases (e.g., *"Fan repair"* → `Electrician`, *"Pipe burst"* → `Plumber`, *"Not cooling"* → `AC Repair`) in `backend/utils/smartSearch.js`.
- **Emergency Service Tagging & Filter:** Providers toggle Emergency readiness; Customers filter online Emergency providers sorted closest-first.
- **Availability Time-Slot Scheduler:** Providers configure active hours/time slots (e.g. `9 AM - 6 PM`); `BookingModal` and backend booking validation enforce only available slots.
- **1-Click Quick Book:** Customers can book a provider's earliest open slot in one click using their saved Profile address and phone number.

### 2. Booking Lifecycle, Escrow & Cash Payments
- **Strict Workflow:** `Pending` → `Accepted` (generates 4-digit start code for Customer) → `In Progress` (provider verifies 4-digit start code) → `Completed`, plus `Rejected` / `Cancelled` (reasons required).
- **Payment Options:** Choose **Online** (`Held_in_Escrow` → `Released` when Customer confirms *Job Satisfied*) or **Pay by Cash** (`Cash_Pending` → Provider marks `Cash Received` → `Paid`, locked against customer reverts).
- **Verified Reviews:** Customers can rate completed bookings (`1–5` stars), dynamically updating provider `averageRating`.

### 3. Financial Reporting & PDF Invoices
- **PDF Invoice Downloads:** Built with `jspdf` and `jspdf-autotable` for `Completed` / `Paid` jobs across Customer `My Bookings`, Provider `Service History`, and `Transactions`.
- **Role-Based Transactions Tab:**
  - **Customer:** Total amount spent and Online vs Cash breakdown.
  - **Provider:** Total earnings, `Online Collected`, `Cash Collected`, and pending clearance.
  - **Admin:** Platform financial overview with total volume and Cash vs Online metrics.

### 4. Real-Time Notifications & Chat
- **Socket.io Notifications:** Persisted notifications (`Notification` model) for new bookings, status transitions, escrow release, cash confirmation, and Admin verification.
- **Booking-Scoped Real-Time Chat (`Message.js` + `ChatWindow.jsx`):**
  - WhatsApp-style chat inside Socket.io rooms (`join_chat`, `send_message`, `receive_message`) with unread message badges.
  - Active only during `Accepted` / `In Progress`; automatically switches to **Read-only** history once `Completed` / `Cancelled` (also auditable by Admin for dispute resolution).

### 5. Admin Governance & Trend Insights
- Provider approval queue & Government ID Blue-Tick verification.
- **Rising Demand (Last 7 Days):** Aggregates search logs (`SearchLog`) to surface trending service categories (e.g., *"Plumber services are trending this week."*).
- Platform-wide User Management and status-filtered Booking Monitor.

---

## Database Models

- `backend/models/User.js` — Account details, GeoJSON `location`, `role`, verification/Blue Tick flags, availability schedule, emergency flag, rating aggregates.
- `backend/models/Service.js` — Category, hourly rate, experience, description, availability hours/slots, emergency availability.
- `backend/models/Booking.js` — Customer/Provider refs, `status`, `startCode`, `statusHistory`, `paymentMethod`, `isPaid`, `paymentStatus`, `completedAt`, pricing.
- `backend/models/Message.js` — `bookingId`, `senderId`, `receiverId`, `message`, `isRead`, `timestamp`.
- `backend/models/Review.js` — Booking-linked customer ratings & comments.
- `backend/models/Notification.js` — Persistent per-user real-time notifications.
- `backend/models/SearchLog.js` — Smart search & category trend telemetry.

---

## Installation & Local Setup

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables
Copy `backend/.env.example` to `backend/.env` and set your values:
```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/skillbridge
JWT_SECRET=your_super_secret_jwt_key
CLIENT_URL=http://localhost:5173
```

### 3. Seed Sample Demo Data & Run Tests
```bash
npm run seed
npm test --prefix backend
```
Demo accounts:
- **Admin:** `admin@skillbridge.com` / `adminpassword`
- **Customer:** `aarav@skillbridge.com` / `password123`
- **Verified Provider:** `ramesh@skillbridge.com` / `password123`
- **Pending Provider:** `ananya@skillbridge.com` / `password123`

---

## Production Build & Hosting (Render.com)

```bash
npm run build
npm start
```

- **Render.com:** Connect this repository using the included [render.yaml](render.yaml) (`buildCommand: npm run build`, `startCommand: npm start`) and configure `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, and `CLIENT_URL`.
- **Heroku:** Uses the included [Procfile](Procfile) (`web: npm start`).
