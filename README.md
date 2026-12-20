# PassOP

A full-stack (MERN) password manager. Add, view, copy, edit and delete logins from a React interface; an Express API stores them in MongoDB with the passwords encrypted.

**Live demo:** [passop-pied.vercel.app](https://passop-pied.vercel.app)

![PassOP vault showing saved logins with the passwords hidden](docs/passop-vault.png)

## Features

- Sign up, log in and log out; each account sees only its own entries
- Account passwords hashed with scrypt and a fresh salt
- Sessions in an `httpOnly`, `SameSite=Strict` cookie that end after 24 hours
- Five failed logins for a username pause further attempts for 15 minutes (counted in MongoDB, so every server copy shares the count)
- At most 20 new accounts per hour from one address
- Add, list and delete saved logins
- Copy the username or password on its own
- Edit the website, username or password in place, with a label on every icon
- Passwords encrypted at rest with AES-256-GCM and a fresh IV for every entry
- Server-side input validation
- Clear error messages when the server or database rejects a request

## Tech stack

- **Frontend:** React, Vite, Tailwind CSS, react-toastify
- **Backend:** Node.js, Express, MongoDB (official driver)
- **Hosting:** Vercel (the React build on Vercel's CDN, the API as a serverless function) and MongoDB Atlas
- **Tests:** Node's built-in test runner (backend), Vitest and React Testing Library (frontend)

## Run it locally

You need Node.js 20.19 or newer and MongoDB running on your computer.

**1. Backend**

```bash
cd backend
npm install
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Paste the printed value after `ENCRYPTION_KEY=` in `backend/.env`, then start the API:

```bash
npm run dev
```

**2. Frontend** (in a second terminal, from the project root)

```bash
npm install
npm run dev
```

Open http://localhost:5173 and create an account. Vite forwards every `/api` request to the backend on port 3000, so the app and API share one address just as in production. The frontend always uses port 5173, because the API accepts requests only from known addresses; if the port is busy, `npm run dev` stops with an error instead of moving to another port.

**Production build on your computer** (optional): `npm run build`, then `npm start` from the project root, and open http://localhost:3000. The backend serves the built app and the API together.

## Deploy

See [DEPLOY.md](DEPLOY.md): Vercel serves the React app and runs the API as a serverless function, with MongoDB Atlas as the database, both on free plans. The same code can also run as one Render web service (`render.yaml`).

How the code is split for this:

- `backend/app.js` builds the Express app; `backend/setup.js` reads the settings and connects it to MongoDB.
- `backend/server.js` runs it as a normal server (on your computer and on Render).
- `api/index.js` hands it to Vercel as a function; `vercel.json` sends `/api/...` requests there and every other page address to the React app.

## API

All routes are under `/api`. Entry routes need a logged-in session and return `401` without one.

| Method | Path | Body | Success |
|--------|------|------|---------|
| GET | `/api/health` | none | `200`, `{ status: "ok" }` |
| POST | `/api/auth/register` | `{ username, password }` | `201`, `{ username }` and a session cookie |
| POST | `/api/auth/login` | `{ username, password }` | `200`, `{ username }` and a session cookie |
| POST | `/api/auth/logout` | none | `204` |
| GET | `/api/auth/me` | none | `200`, `{ username }` |
| GET | `/api/passwords` | none | `200`, list of `{ id, site, username, password }` |
| POST | `/api/passwords` | `{ site, username, password }` | `201`, the saved entry |
| PATCH | `/api/passwords/:id` | any of `{ site, username, password }` | `200`, the updated entry |
| DELETE | `/api/passwords/:id` | none | `204` |

Invalid input returns `400`, an unknown id `404`, a request from another website `403`, too many login attempts or new accounts `429` and a body over 10 KB `413`, each with a `message`. Responses are sent with `Cache-Control: no-store`, so the browser does not keep decrypted passwords on disk.

## Tests and checks

**Backend** (59 tests, needs MongoDB running). They use a temporary database and drop it when they finish, and cover the API, logins, serving the built app, running behind a proxy, the settings for each host and the Vercel entry point.

```bash
cd backend
npm test
```

**Frontend** (48 tests with Vitest and React Testing Library, no backend or browser needed), from the project root:

```bash
npm test
```

They render the real screens in a simulated page (jsdom) with the API replaced by fakes, and cover logging in and out, adding (including fast repeated clicks), Show/Hide, copying, editing, deleting and error messages. Use `npm run test:watch` to rerun them on every save.

**Lint** for the whole project, from the project root:

```bash
npm run lint
```

## Security limits

This is a learning project. Do not use it for real accounts.

- The server holds the encryption key, so whoever runs the server can read every saved entry.
- Only saved passwords are encrypted. Site addresses and usernames are stored as plain text.
- Accounts have no password reset, email check or second factor.
- Locally the server listens only on `127.0.0.1`. Anywhere else, serve it over HTTPS with `COOKIE_SECURE=true` (on Vercel and Render this is automatic).
- The app and API must be served from the same address, or the browser will not send the cookie.
