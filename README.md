# PCForge starter
Mobile-first computer hardware storefront. This is a partial starter, not a completed final submission.

## Windows / VS Code setup
1. Install Node.js 22 and open this extracted folder in VS Code.
2. Create a fresh Supabase project. Run database/schema.sql once in SQL Editor.
3. In a terminal: `cd backend`, `Copy-Item .env.example .env`, `npm.cmd install`. Fill SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from your project settings. Keep the service role key private. Run `npm.cmd run dev`. Check http://localhost:3000/health.
4. In another terminal from the project root: `cd frontend`, `Copy-Item .env.example .env`, `npm.cmd install`, `npm.cmd run dev`. Open http://localhost:5173.
5. Register and sign in. Test catalog, product details and cart. For admin, register a separate account and use the commented SQL promotion statement with its exact UUID from Supabase Authentication Users. Sign in again.
6. Optional: configure your own authorized Gemini API key in backend .env, restart backend and test AI finder. No key goes into frontend.
7. PWA: in frontend run `npm.cmd run build` then `npm.cmd run preview`. Add http://localhost:4173 to FRONTEND_URL (comma-separated) and restart backend. Inspect Chrome Application > Manifest and Service Workers. Browse catalog online then test offline.

## Scope / limitations
Implemented source: auth, server role checks, catalog search/category/pagination API, product detail, persistent cart, admin product CRUD (soft delete), AI product ID validation, basic builder preview, PWA config and icons. Sample inventory is illustrative. No actual product photos are included; use admin image URL field.
Not implemented: checkout/order creation, stock reservation, coupon application, payment gateway/webhooks, order cancellation, full admin management/reports, full compatibility and automatic budget recommendation, cart offline cache, comprehensive API documentation, design patterns/abstract classes, automated integration tests, deployment and Lighthouse proof. Do not submit as complete. Registration auto-confirms email for classroom development only.

## Deployment later
Backend: Render root backend, build npm install, start npm start. Set private environment variables. Frontend: Vercel root frontend, Vite preset, set VITE_API_BASE_URL to deployed backend URL plus /api/v1. Set backend FRONTEND_URL to deployed frontend origin. Never commit .env.

## Verification
No live Supabase or Gemini credentials are bundled. Dependency installation, browser testing and live integration must be performed locally.
