# Deploying PassOP

PassOP runs as **one Render web service** (free plan) that serves both the React app and the API, with **MongoDB Atlas** (free M0 cluster) as the database. Because the app and the API share one address, the login cookie works without any cross-site settings.

You need three free accounts: GitHub, MongoDB Atlas and Render. Allow about 30 minutes.

## 1. Put the code on GitHub

1. Check that `backend/.env` is **not** going to be uploaded. The project's `.gitignore` already excludes `.env`, `node_modules` and `dist`.
2. Create a new repository on GitHub (for example `PassOP-mongo`) and push the project to it, using GitHub Desktop or:

   ```bash
   git init
   git add .
   git status        # backend/.env must NOT be in this list
   git commit -m "PassOP"
   git branch -M main
   git remote add origin https://github.com/<your-username>/PassOP-mongo.git
   git push -u origin main
   ```

3. On GitHub, open the repository and confirm there is no `.env` file inside `backend/`.

## 2. Create the database on MongoDB Atlas

1. Sign up at https://www.mongodb.com/cloud/atlas and create a **free (M0) cluster**. Pick a region close to Render's Singapore region, such as AWS Mumbai (`ap-south-1`) or Singapore (`ap-southeast-1`).
2. **Database Access → Add New Database User.** Use password authentication and click *Autogenerate Secure Password*. Save the password somewhere safe. Give the user *Read and write to any database*.
3. **Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`). Render's free plan has no fixed address, so this is needed; the long generated password is what protects the database.
4. **Database → Connect → Drivers.** Copy the connection string. It looks like:

   ```
   mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
   ```

   Replace `<password>` with the database user's password. If the password has characters such as `@`, `:` or `/`, generate a new one without them.

## 3. Create a production encryption key

Generate a **new** key for production. Don't reuse the one on your computer:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Keep a copy somewhere safe. If this key is lost or changed, the passwords saved on the live site can no longer be decrypted.

## 4. Create the service on Render

1. Sign up at https://render.com with your GitHub account.
2. Click **New → Blueprint**, pick the repository, and Render reads `render.yaml`. (Alternatively, use **New → Web Service** with the settings in the table below.)
3. When asked, fill in the two secret values:
   - `MONGO_URI`: the Atlas connection string from step 2
   - `ENCRYPTION_KEY`: the key from step 3
4. Click **Apply** / **Create**. The first build takes a few minutes.

| Setting | Value |
|---------|-------|
| Runtime | Node |
| Build command | `npm ci --include=dev && npm run build && npm ci --prefix backend --omit=dev` |
| Start command | `node backend/server.js` |
| Health check path | `/api/health` |
| Environment variables | `MONGO_URI`, `ENCRYPTION_KEY`, `DB_NAME=passop` |

Nothing else needs to be set. On Render the server detects `RENDER` and automatically:

- listens on every address (`0.0.0.0`) on the port Render gives it
- marks the session cookie `Secure` and sends the HTTPS-only header
- trusts Render's proxy, so the login limit counts each visitor separately
- accepts requests only from the site's own address (`RENDER_EXTERNAL_URL`)

## 5. Check that it works

1. Open `https://<your-service>.onrender.com/api/health`. It should show `{"status":"ok"}`.
2. Open the site, create an account with test data, then add, copy, edit and delete an entry.
3. Refresh the page: you should still be logged in. Log out and back in.
4. Render's **Logs** tab should show `MongoDB connected successfully` and `Serving the app from dist/`.

Every push to `main` deploys again automatically.

## Things to know about the free plan

- The service **sleeps after about 15 minutes** without visits. The next visit wakes it, which can take up to a minute; the page then loads normally. Mention this if you share the link (for example on your resume).
- Restarting clears the failed-login counter, which is kept in memory.
- The Atlas M0 cluster has 512 MB of storage, far more than this app needs.

## Troubleshooting

| What you see | Likely cause |
|--------------|--------------|
| Build log: `Could not start the server: ENCRYPTION_KEY ...` | `ENCRYPTION_KEY` is missing or not 64 hex characters |
| Build log: `MONGO_URI is not set` | Add `MONGO_URI` under the service's **Environment** tab |
| Log: `querySrv ENOTFOUND` or `bad auth` | The connection string or its password is wrong |
| Log: timeout connecting to MongoDB | Atlas **Network Access** doesn't allow `0.0.0.0/0` |
| Saved passwords show as unreadable | `ENCRYPTION_KEY` was changed after they were saved |
| "Origin not allowed" | The site was opened from an address other than its Render one. If you add a custom domain, set `FRONTEND_ORIGIN` to it |
