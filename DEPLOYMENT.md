# Deploying Stratos Weather to Render

This guide covers pushing **Stratos Weather** to GitHub and deploying it as a production Node.js + Express.js web service on **Render** with HTTPS (required for browser GPS Geolocation) and persistent report storage.

## 1. Local Production Verification (Before Pushing)

Verify the production build and Express server locally first:

```bash
npm install
npm run build
NODE_ENV=production PORT=3000 npm start
```

Check these URLs locally in your browser or terminal:
- `http://localhost:3000/` (frontend served by Express from `dist/`)
- `http://localhost:3000/api/health`
- `http://localhost:3000/api/weather?city=London`
- `http://localhost:3000/api/reports`

## 2. Push Project to GitHub

Initialize Git (if not already initialized) and push to a GitHub repository:

```bash
git init
git add .
git commit -m "Prepare Stratos Weather for Render production deployment"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO_NAME>.git
git push -u origin main
```

## 3. Deploy on Render

### Option A: Automatic Setup Using `render.yaml` (Blueprint)
1. Sign in to [Render](https://dashboard.render.com/).
2. Click **New +** → **Blueprint**.
3. Connect your GitHub account and select your `stratos-weather` repository.
4. Render automatically reads `render.yaml` (Node `22.18.0`, build command `npm install --include=dev && npm run build`, start command `npm start`, health check `/api/health`).
5. Click **Apply** to start the deployment.

### Option B: Manual Web Service Setup
1. Sign in to [Render](https://dashboard.render.com/) and click **New +** → **Web Service**.
2. Connect your GitHub repository.
3. Configure the service settings:
   - **Runtime**: `Node`
   - **Branch**: `main`
   - **Build Command**: `npm install && npm run build` *(important: do not leave as `npm install` alone so Vite builds `dist/index.html` during the build phase)*
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
4. Add **Environment Variables**:
   - `NODE_ENV` = `production`
   - `NODE_VERSION` = `22.18.0`
   - *(Optional, with Render Persistent Disk)* `REPORTS_DATA_DIR` = `/var/data/stratos`
5. Click **Create Web Service**.

## 4. Persistent Storage for Submitted Weather Reports

- **With Render Persistent Disk (Starter plan or higher — recommended for true cloud persistence)**:
  1. Open your Render Web Service → **Disks** → **Add Disk**.
  2. Set **Name**: `stratos-reports-data`, **Mount Path**: `/var/data/stratos`, **Size**: `1 GB`.
  3. Add Environment Variable `REPORTS_DATA_DIR=/var/data/stratos` and redeploy.
  4. Verify `GET /api/health` shows `"persistentDiskConfigured": true`.
- **On Render Free Plan**:
  - Render's Free tier uses an ephemeral filesystem (disks cannot be attached). Stratos Weather automatically stores reports in `./data/reports.json` while the container is awake, but Render resets ephemeral files on redeploy or inactivity spin-down.

## 5. Post-Deployment Verification Checklist

Once Render displays **Live** with your `https://<your-service>.onrender.com` URL:

1. Open `https://<your-service>.onrender.com/api/health` → confirm `HTTP 200`, `"status": "healthy"`, and `X-Response-Time` header.
2. Open `https://<your-service>.onrender.com/` → verify the browser prompts for **Location Permission** (works automatically over Render's HTTPS URL) and loads your real local city & live Open-Meteo weather.
3. Test **Search City** (e.g. Tokyo, Zurich), **Refresh**, **°C / °F** toggle, and **Theme** controls.
4. Submit a report in the **Reports** tab → reload the page → confirm it appears in the table from `GET /api/reports`.
5. Test `https://<your-service>.onrender.com/api/about` and `https://<your-service>.onrender.com/api/test`.
