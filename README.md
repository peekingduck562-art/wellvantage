# WellVantage

Gym trainer management platform — NestJS GraphQL API with Google OAuth and PostgreSQL.

---

## Prerequisites

- Node.js 18+
- PostgreSQL running locally (or via Docker)
- A Google OAuth 2.0 app ([console.cloud.google.com](https://console.cloud.google.com))

---

## Setup

### 1. Install dependencies

```bash
cd backend
npm install
```

### 2. Configure environment variables

Copy the example file and fill in your values:

```bash
cp backend/.env.example backend/.env
```

Required variables in `backend/.env`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/wellvantage_monolith"
JWT_SECRET="your-secret-here"
JWT_EXPIRATION="1d"
GOOGLE_CLIENT_ID="your-google-client-id"
GOOGLE_CLIENT_SECRET="your-google-client-secret"
GOOGLE_CALLBACK_URL="http://localhost:8000/auth/google/callback"
FRONTEND_URL=""          # leave blank to use the built-in success page
PORT=8000
```

### 3. Push the database schema

```bash
cd backend
npx prisma db push
```

---

## Running the server

### Development (watch mode)

```bash
cd backend
npm run start:dev
```

### Production

```bash
cd backend
npm run build
node dist/main.js
```

The server starts on **http://localhost:8000**.

| Endpoint | Description |
|---|---|
| `POST /graphql` | All API queries and mutations |
| `GET /auth/google` | Initiates Google OAuth login |
| `GET /auth/google/callback` | OAuth callback — issues JWT and redirects |
| `GET /login.html` | Login page |

---

## Authentication

1. Navigate to `http://localhost:8000/login.html` (or redirect users to `GET /auth/google`).
2. After Google sign-in, you receive a **JWT access token**.
3. Include it in all subsequent GraphQL requests:

```
Authorization: Bearer <token>
```

---

## Running tests

```bash
cd backend
npx jest --config test/jest-e2e.json --runInBand --forceExit
```
