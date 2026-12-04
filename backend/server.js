// Runs the app as a normal long-running server: on your computer and on Render.
// (On Vercel, vercel.js is used instead.)
const fs = require('node:fs')
const path = require('node:path')
const dotenv = require('dotenv')
const { readSettings, buildApp } = require('./setup')

dotenv.config({ path: path.join(__dirname, '.env'), quiet: true })

// The folder `npm run build` creates. When it exists, the app is served next to the API.
const STATIC_DIR = path.join(__dirname, '..', 'dist')

async function startServer() {
  const settings = readSettings()
  const hasBuild = fs.existsSync(path.join(STATIC_DIR, 'index.html'))
  const { app, client, ready } = buildApp(settings, { staticDir: hasBuild ? STATIC_DIR : undefined })

  // Start taking requests only once MongoDB answers, so a wrong setting shows up straight away.
  await Promise.all([client.connect(), ready])
  console.log('MongoDB connected successfully')

  const server = app.listen(settings.port, settings.host, (error) => {
    if (error) throw error
    console.log(`PassOP listening on http://${settings.host}:${settings.port}`)
    console.log(hasBuild ? 'Serving the app from dist/' : 'No build in dist/, serving the API only')
  })

  // Hosts stop the old copy with SIGTERM during each deploy: finish open requests, then exit.
  const shutDown = (signal) => {
    console.log(`${signal} received, shutting down`)
    setTimeout(() => process.exit(1), 10_000).unref()
    server.close(() => client.close().finally(() => process.exit(0)))
  }
  process.once('SIGTERM', shutDown)
  process.once('SIGINT', shutDown)
}

startServer().catch((error) => {
  console.error('Could not start the server:', error.message)
  process.exit(1)
})
