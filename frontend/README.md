# Immersive India — Frontend Landing Page

Editorial Next.js (App Router, TypeScript, Tailwind CSS, Framer Motion) landing page and public shop discovery experience for **Immersive India**.

## Backend Integration

This frontend connects to the existing ASP.NET Core Web API (`src/ImmersiveIndia.Api`) via server-side calls and Next.js Route Handler proxies so backend URLs are never exposed to the browser and no backend CORS changes are required:

- `GET /api/v1/shops` (proxied via `/api/shops`) — lists active, approved, publicly visible shops (`ShopListResponse<ShopPublicResponse>`).
- `GET /api/v1/shops/{shopId}` (proxied via `/api/shops/[shopId]`) — retrieves public details for a single shop (`ShopPublicResponse`).
- `GET /api/v1/assets/{assetId}/content` (proxied via `/api/assets/[assetId]`) — streams approved shop profile photographs.

Per the V3 API specification, customer product catalogue endpoints (`/api/v1/shops/{shopId}/products`) require authentication and are not called anonymously by this landing page.

## Environment Variables

Copy `.env.example` to `.env` if you need custom values:

```env
BACKEND_API_BASE_URL=http://host.docker.internal:54928
NEXT_PUBLIC_LOGIN_URL=/#explore-shops
```

- `BACKEND_API_BASE_URL`: Base URL of the ASP.NET Core backend. Defaults in `launchSettings.json` to `http://localhost:54928` (or `http://host.docker.internal:54928` from inside Docker).
- `NEXT_PUBLIC_LOGIN_URL`: Configurable navigation target for the navbar Login link.

## Running with Docker (Recommended)

All frontend dependencies (`node_modules`) are installed inside the Docker image using `npm ci`.

### Development

```bash
cd frontend
docker compose up --build
```

Open `http://localhost:3000`.

### Production

```bash
cd frontend
docker compose --profile prod up --build -d
```

Or build and run the standalone production image directly:

```bash
cd frontend
docker build --target runner -t immersive-india-frontend:prod .
docker run --rm -p 3000:3000 -e BACKEND_API_BASE_URL=http://host.docker.internal:54928 immersive-india-frontend:prod
```
