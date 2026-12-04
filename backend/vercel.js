// The app on Vercel. api/index.js hands every /api request to it (see vercel.json), while
// Vercel serves the built React app (dist/) by itself.
//
// Vercel runs this file as a function: it loads once per copy of the function, then the same
// copy answers many requests. So each copy connects to MongoDB once, and later requests reuse
// that connection.
const express = require('express')
const { readSettings, buildApp } = require('./setup')

const entry = express()
entry.disable('x-powered-by')

// Connects to MongoDB and creates the indexes, like server.js does before it starts.
async function start() {
  const { app, client, ready } = buildApp(readSettings())
  try {
    await Promise.all([client.connect(), ready])
  } catch (error) {
    await client.close().catch(() => {})
    throw error
  }
  // Lets the tests close the connection.
  entry.locals.client = client
  return app
}

// If connecting fails (a wrong setting, or MongoDB unreachable for a moment), the next request
// tries again with a new client. Reusing the old one would not help: after a failed first
// connection, the MongoDB driver answers every later query with "Topology is closed".
let starting
function getApp() {
  starting ??= start().catch((error) => {
    starting = undefined
    throw error
  })
  return starting
}

// Exporting an Express app (rather than a plain function) also tells Vercel not to read the
// request body first, so express.json() and its 10 KB limit work as everywhere else.
entry.use(async (req, res, next) => {
  let app
  try {
    app = await getApp()
  } catch (error) {
    // The real reason goes to Vercel's logs; the visitor gets the usual short message.
    console.error('Could not start the app:', error.message)
    return res.status(500).set('Cache-Control', 'no-store').json({ message: 'Server error' })
  }
  app(req, res, next)
})

module.exports = entry
