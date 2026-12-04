# Deploying PassOP

PassOP runs on **Vercel** (free Hobby plan) with **MongoDB Atlas** (free M0 cluster) as the database:

- Vercel builds the React app (`npm run build`) and serves the files in `dist/` from its CDN.
- `api/index.js` runs the Express API as a **serverless function**. `vercel.json` sends every `/api/...` request to it and every other page address to the React app.
- The app and the API share one address, so the login cookie works without any cross-site settings.

A serverless function runs only while it answers requests, so nothing has to stay awake. The first request after a quiet spell takes a little longer, while the function starts and connects to MongoDB.

You need three free accounts: GitHub, MongoDB Atlas and Vercel. Moving from Render? Read [Moving from Render](#moving-from-render) first: it skips steps 2 and 3.

## 1. Put the code on GitHub

1. Check that `backend/.env` is **not** going to be uploaded. The project's `.gitignore` already excludes `.env`, `node_modules` and `dist`.
2. Create a repository on GitHub and push the project to it, using GitHub Desktop or:

   ```bash
   git init
   git add .
   git status        # backend/.env must NOT be in this list
   git commit -m "PassOP"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repository>.git
   git push -u origin main
   ```

3. On GitHub, open the repository and confirm there is no `.env` file inside `backend/`.

## 2. Create the database on MongoDB Atlas

1. Sign up at https://www.mongodb.com/cloud/atlas and create a **free (M0) cluster**. Pick a region close to you, such as AWS Mumbai (`ap-south-1`).
2. **Database Access → Add New Database User.** Use password authentication and click *Autogenerate Secure Password*. Save the password somewhere safe. Give the user *Read and write to any database*.
3. **Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`). Vercel functions have no fixed address, so this is needed; the long generated password is what protects the database.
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

## 4. Create the project on Vercel

1. Sign up at https://vercel.com with your GitHub account (the free **Hobby** plan, for personal projects).
2. Click **Add New → Project** and **Import** the repository.
3. Leave the build settings as they are. Vercel reads them from `vercel.json`:

   | Setting | Value |
   |---------|-------|
   | Framework | Vite |
   | Install command | `npm ci && npm ci --prefix backend --omit=dev` |
   | Build command | `npm run build` |
   | Output directory | `dist` |
   | Function region | Mumbai (`bom1`) |

4. Open **Environment Variables** and add the two secrets:
   - `MONGO_URI`: the Atlas connection string
   - `ENCRYPTION_KEY`: the key from step 3
5. Click **Deploy**. The first build takes a minute or two.

Nothing else needs to be set. On Vercel the server sees `VERCEL` and automatically:

- marks the session cookie `Secure` and sends the HTTPS-only header
- trusts Vercel's proxy, so the login limit counts each visitor separately
- accepts requests only from the project's own addresses: its production address, the address of each Git branch and the address of each deployment
- keeps the MongoDB connection for the next requests, and closes connections that sit idle for 5 seconds

The function runs in Mumbai (`"regions": ["bom1"]` in `vercel.json`), close to an Atlas cluster in Mumbai. If your cluster is somewhere else, change it to the nearest [Vercel region](https://vercel.com/docs/regions), because every database query travels between the two.

## 5. Check that it works

1. Open `https://<your-project>.vercel.app/api/health`. It should show `{"status":"ok"}`. This also shows that `vercel.json` sends `/api` requests to the function, and that the function connected to MongoDB: on Vercel the API answers only once it has.
2. Open the site, create an account with test data, then add, copy, edit and delete an entry.
3. Refresh the page: you should still be logged in. Log out and back in.
4. If something fails, open the project on Vercel and check **Logs**.

Every push to `main` deploys again automatically. Pushes to other branches get their own preview address.

## Moving from Render

Both hosts can use the same database, so accounts and saved passwords carry over.

1. On Render, open the PassOP service → **Environment** and copy `MONGO_URI` and `ENCRYPTION_KEY`. Use **exactly the same** values on Vercel: with a different key, the saved passwords cannot be decrypted. Atlas already allows every address, because Render needed it too.
2. Follow step 4 above with those two values, then check step 5. Log in with an existing account: its saved passwords should show normally.
3. Point your links (README, resume, LinkedIn) to the Vercel address.
4. On Render, delete the PassOP service (**Settings → Delete Web Service**). If you created it with **New → Blueprint**, also delete the Blueprint, so it is not created again. This frees Render's free hours for your other services. `render.yaml` can stay in the repository; it does nothing without a service.

## Things to know about the free plans

- Vercel's Hobby plan is for personal, non-commercial projects.
- Failed logins are counted in the `loginAttempts` collection. Only a hash of the visitor's address and username is stored, and MongoDB deletes each count about 15 minutes later.
- The Atlas M0 cluster has 512 MB of storage, far more than this app needs.

## Troubleshooting

Changes to environment variables apply only to new deployments: after changing one, open **Deployments**, then click **⋯ → Redeploy** on the latest one.

When the API cannot start, every `/api` request answers `500` with `{"message":"Server error"}`, and **Logs** shows the reason in a line that starts with `Could not start the app:`. The next request tries again, so a short MongoDB outage fixes itself.

| What you see | Likely cause |
|--------------|--------------|
| Log: `ENCRYPTION_KEY must be 64 hex characters` | `ENCRYPTION_KEY` is missing or wrong |
| Log: `MONGO_URI is not set` | Add `MONGO_URI` under **Settings → Environment Variables** |
| Log: `Authentication failed`, `bad auth` or `querySrv ENOTFOUND` | The connection string or its password is wrong. Copy it again, with no spaces around it |
| Log: `Server selection timed out` (after about 10 seconds) | Atlas **Network Access** doesn't allow `0.0.0.0/0` |
| Saved passwords show as unreadable | `ENCRYPTION_KEY` is not the one they were saved with |
| "Origin not allowed" | The site was opened from an address the app does not know, such as a second custom domain. Set `FRONTEND_ORIGIN` to every address it is opened from, separated by commas |
| `/api/...` returns the app's page or Vercel's 404 page | `vercel.json` is missing from the repository root, or the project's settings override it |

## Alternative: one Render web service

The same code also runs as a normal server on Render, which serves the app and the API together. `render.yaml` describes the service: on Render choose **New → Blueprint** and fill in `MONGO_URI` and `ENCRYPTION_KEY`, or use **New → Web Service** with these settings:

| Setting | Value |
|---------|-------|
| Runtime | Node |
| Build command | `npm ci --include=dev && npm run build && npm ci --prefix backend --omit=dev` |
| Start command | `node backend/server.js` |
| Health check path | `/api/health` |
| Environment variables | `MONGO_URI`, `ENCRYPTION_KEY`, `DB_NAME=passop` |

On Render the server sees `RENDER` and sets up the same protections as on Vercel. Render's free web services sleep after about 15 minutes without visits, and the next visit can take up to a minute to wake one. They also share 750 free hours a month per workspace.
