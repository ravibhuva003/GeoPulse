# GeoPulse — Consent-First Live Location Sharing Web Application

A full-stack, responsive Live Location Sharing web application built with **React + Tailwind CSS + Leaflet.js (OpenStreetMap)** on the frontend and **Node.js + Express + MongoDB + Socket.IO + JWT** on the backend.

## Core Principles

- **Explicit Opt-In Only**: Recipient location is **never** accessed on page load or collected covertly. Coordinates are requested via the Browser Geolocation API only after the user clicks **Share My Current Location** and grants browser permission.
- **No Fallback Tracking**: If the recipient denies browser permission, the app displays a clear notice and never attempts IP geolocation or alternative tracking.
- **Full Recipient Control**: Live updates via `watchPosition()` over Socket.IO stop immediately when the recipient taps **Stop Sharing**, closes the page, or when the link expires or is revoked by the admin.
- **Privacy by Design**: Cryptographically random 256-bit tokens (stored as SHA-256 hashes), minimal data storage (no IP addresses or device fingerprints), and configurable automated data retention cleanup.

---

## Project Structure

```text
live-location-app/
├── backend/
│   ├── src/
│   │   ├── config/          # Environment validation & MongoDB connection
│   │   ├── middleware/      # JWT auth, rate limiters, error handling
│   │   ├── models/          # Mongoose models (Admin, SharingLink, LocationSession, LocationUpdate)
│   │   ├── routes/          # Auth, Admin, and Public Share REST APIs
│   │   ├── scripts/         # Admin seed CLI script
│   │   ├── services/        # Link expiration sync & retention cleanup jobs
│   │   ├── socket/          # Authenticated Socket.IO real-time handlers
│   │   ├── utils/           # Crypto (token generation, SHA-256, AES-GCM)
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   │   └── integration.test.js
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/      # AdminLayout, LeafletMap, Logo, StatusBadge
│   │   ├── context/         # AuthContext, ThemeContext, AdminSocketContext
│   │   ├── pages/           # Login, Dashboard, Generate, Manage Links, Map, History, Public Share, Privacy
│   │   ├── utils/           # API client & formatters
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── vercel.json
│   └── package.json
└── render.yaml
```

---

## Local Installation & Setup

### Prerequisites
- Node.js 18+ (tested with Node 24)
- MongoDB (local MongoDB Community Server or MongoDB Atlas connection URI)

### 1. Configure Backend
```bash
cd live-location-app/backend
npm install
cp .env.example .env
```

Edit `backend/.env`:
- Set `MONGODB_URI` to your MongoDB connection string (or set `USE_IN_MEMORY_DB=true` for quick local evaluation without a MongoDB server).
- Set strong random values for `JWT_SECRET` and `TOKEN_ENCRYPTION_KEY`.
- Set `CLIENT_URL=http://localhost:5173` and `PUBLIC_SHARE_BASE_URL=http://localhost:5173`.

Optional — seed an admin account via CLI (otherwise the `/admin/login` page automatically lets you create the first admin when 0 admins exist):
```bash
npm run seed admin@example.com YourStrongPassword123!
```

Start the backend server:
```bash
npm run dev
```
The API + Socket.IO server runs on `http://localhost:5000`.

### 2. Configure Frontend
```bash
cd live-location-app/frontend
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Running Automated Tests

1. **Fast API + Auth + Socket.IO Flow Suite** (uses an in-memory persistence adapter, no external database required):
```bash
cd live-location-app/backend
npm test
```

2. **Full MongoDB Integration Suite** (uses `mongodb-memory-server` to test against a real MongoDB instance):
```bash
cd live-location-app/backend
npm run test:integration
```

---

## Deployment Guide (Render + Vercel)

### Backend on Render
1. Push `live-location-app` to your Git repository.
2. On [Render](https://render.com), create a **New Web Service** (or use the included `render.yaml` Blueprint) pointing to `backend/` as the root directory:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Set environment variables in Render:
   - `NODE_ENV=production`
   - `MONGODB_URI` = your MongoDB Atlas URI
   - `JWT_SECRET` = 64+ char random string
   - `TOKEN_ENCRYPTION_KEY` = 32+ char random string
   - `CLIENT_URL` = your Vercel frontend origin (e.g., `https://your-app.vercel.app`)
   - `PUBLIC_SHARE_BASE_URL` = `https://your-app.vercel.app`
   - `LOCATION_RETENTION_HOURS` = `72`

### Frontend on Vercel
1. On [Vercel](https://vercel.com), import the project with `frontend/` as the **Root Directory**.
2. Framework preset: **Vite** (`npm run build`, output directory `dist`). `frontend/vercel.json` is included for SPA client-side routing (`/share/:token`, `/admin/*`).
3. Add Environment Variables in Vercel:
   - `VITE_API_URL` = `https://your-render-backend.onrender.com`
   - `VITE_SOCKET_URL` = `https://your-render-backend.onrender.com`
4. Deploy! Ensure HTTPS is enabled (default on Vercel & Render), as browsers require a secure context (`https://` or `localhost`) for `navigator.geolocation`.
