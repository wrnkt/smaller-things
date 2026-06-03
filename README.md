# smaller things.

> A daily drip of actionable knowledge — a Tanchee product

Small, specific, immediately useful pieces of information delivered to your feed every day — filtered to what you care about.

---

## Stack

| Layer | Tech |
|---|---|
| Frontend | React + Vite |
| Backend | FastAPI (Python) |
| Database | SQLite → PostgreSQL |
| Payments | Stripe |
| Auth | JWT (email/password) |
| AI | Anthropic Claude (tidbit generation) |
| Deploy | Vercel (frontend) + Render (backend) |

---

## Project Structure

```
smaller-things/
├── frontend/          # React/Vite app
│   ├── src/
│   │   ├── App.jsx         # Main app (all views)
│   │   └── main.jsx
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
│
├── backend/           # FastAPI
│   ├── app/
│   │   ├── main.py         # App entry, CORS, router mounts
│   │   ├── database.py     # SQLAlchemy setup
│   │   ├── auth.py         # JWT helpers
│   │   ├── models/
│   │   │   ├── user.py
│   │   │   └── tidbit.py
│   │   ├── routers/
│   │   │   ├── auth.py     # /auth/signup, /auth/login
│   │   │   ├── tidbits.py  # /tidbits CRUD
│   │   │   ├── feed.py     # /feed (personalized, gated by plan)
│   │   │   ├── users.py    # /users/me, preferences
│   │   │   └── payments.py # /payments/checkout, /payments/webhook
│   │   └── services/
│   │       ├── drip.py     # Feed selection logic
│   │       ├── ai.py       # Claude tidbit generation
│   │       └── stripe.py   # Stripe checkout helpers
│   ├── requirements.txt
│   ├── seed.py             # Seed DB with starter tidbits
│   └── .env.example
│
├── scripts/
│   └── scrape_seed.py      # AI-assisted content ingestion pipeline
│
└── docker-compose.yml
```

---

## Getting Started

### Backend

```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # fill in secrets
python seed.py                # seed the database
uvicorn app.main:app --reload
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Environment Variables

See `backend/.env.example` for all required variables:
- `SECRET_KEY` — JWT signing secret
- `ANTHROPIC_API_KEY` — for AI tidbit generation
- `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`
- `DATABASE_URL` — defaults to SQLite for local dev

---

## Payment Tiers

| Plan | Price | Daily Tidbits | Topics |
|---|---|---|---|
| Free | $0 | 1 | None (random) |
| Spark | $4.99/mo | 5 | Up to 3 |
| Flow | $9.99/mo | Unlimited | Full control |
| Deep | $19.99/mo | Unlimited | Full + digests |

---

## Deployment

**Frontend → Vercel**
```bash
cd frontend && vercel --prod
```

**Backend → Render**
- Connect repo, set root to `backend/`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`

---

*smaller things — a Tanchee product*
