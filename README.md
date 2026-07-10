# Noir Salon — Booking API

Backend for the Noir Salon booking platform. Built with **Hono** + **Cloudflare D1**, deployed on **Cloudflare Workers**.

> Frontend repo: [booking-platform](https://github.com/oyeNino/booking-platform)

## Tech Stack

- **Runtime**: Cloudflare Workers (edge)
- **Framework**: [Hono](https://hono.dev) (TypeScript)
- **Database**: Cloudflare D1 (SQLite at the edge)
- **Auth**: JWT (HS256) + PBKDF2 password hashing
- **Bot Protection**: Cloudflare Turnstile
- **Email**: Resend (OTP delivery)
- **Rate Limiting**: Cloudflare KV

## API Endpoints

### Public

| Method | Path | Description |
|--------|------|-------------|
| GET | `/slots/:serviceId/:date` | Get available time slots |
| GET | `/bookings/:bookingId` | Get booking details |
| POST | `/bookings` | Create a booking |
| POST | `/waitlist` | Join waitlist |

### Admin (JWT protected)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/admin/setup` | One-time admin account creation |
| POST | `/admin/login` | Login, returns JWT |
| POST | `/admin/forgot-password` | Send OTP to admin email |
| POST | `/admin/verify-otp` | Verify OTP, get reset token |
| POST | `/admin/reset-password` | Set new password |
| GET | `/admin/bookings/today` | Today's bookings |
| GET | `/admin/bookings/week` | This week's bookings |
| GET | `/admin/bookings/:date` | Bookings for a specific date |
| PATCH | `/admin/bookings/:id/cancel` | Cancel a booking |

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create config files

```bash
cp wrangler.toml.example wrangler.toml
cp .dev.vars.example .dev.vars
```

### 3. Create D1 database

```bash
npm run db:create
# Copy the database_id from the output into wrangler.toml
```

### 4. Apply database schema

```bash
# Local development
npm run db:migrate:local

# Production
npm run db:migrate
```

### 5. Set production secrets

```bash
npx wrangler secret put JWT_SECRET
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put SETUP_SECRET
```

### 6. Run locally

```bash
npm run dev
```

### 7. Deploy

```bash
npm run deploy
```

### 8. Create admin account (one-time)

```bash
curl -X POST https://api.book.yourdomain.com/admin/setup \
  -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"YourP@ss1","name":"Admin","setupSecret":"your-setup-secret"}'
```

## Security

- **Turnstile** on all public POST endpoints (bot protection)
- **Rate limiting** per IP (KV-backed)
- **PBKDF2** (100K iterations) for password hashing — native Web Crypto, no dependencies
- **JWT** (HS256) with 24h expiry for admin sessions
- **OTP** for password reset — 6 digits, 10-min expiry, single-use
- **UNIQUE constraints** at database level prevent double bookings
- **CORS** locked to frontend origin

## Project Structure

```
booking-api/
├── src/
│   ├── index.ts              # Entry point, CORS, routing
│   ├── config.ts             # Services, working hours, slot generation
│   ├── types.ts              # TypeScript types
│   ├── routes/
│   │   ├── public.ts         # Slots, bookings, waitlist
│   │   └── admin.ts          # Auth, dashboard, OTP reset
│   ├── middleware/
│   │   ├── auth.ts           # JWT verification
│   │   └── rateLimit.ts      # KV-backed rate limiting
│   └── utils/
│       ├── validation.ts     # Input validators
│       ├── crypto.ts         # PBKDF2 hashing, OTP & booking ID generation
│       ├── turnstile.ts      # Cloudflare Turnstile verification
│       └── email.ts          # OTP email via Resend
├── schema.sql                # D1 database schema
├── wrangler.toml.example     # Wrangler config template (safe to commit)
├── .dev.vars.example         # Local secrets template (safe to commit)
├── wrangler.toml             # Your actual config (gitignored)
├── .dev.vars                 # Your local secrets (gitignored)
└── .gitignore
```

## License

MIT — Built by [oyeNino](https://instagram.com/oye.nino)
