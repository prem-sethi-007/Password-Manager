// The app on Vercel. api/index.js hands every /api request to it (see vercel.json), while
// Vercel serves the built React app (dist/) by itself.
//
// Vercel runs this file as a function: it loads once per copy of the function, then the same
// copy answers many requests. So the MongoDB connection made by the first request is reused
// by the later ones instead of connecting each time.
const { readSettings, buildApp } = require('./setup')

const { app, client, ready } = buildApp(readSettings())
ready.catch((error) => console.error('Could not create the MongoDB indexes:', error.message))

// Lets the tests close the connection.
app.locals.client = client

// Exporting the Express app itself (rather than a wrapper function) also tells Vercel not to
// read the request body first, so express.json() and its 10 KB limit work as everywhere else.
module.exports = app
