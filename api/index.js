// Vercel turns each file in api/ into a serverless function. vercel.json sends every /api/...
// request here, and this file only hands them to the Express app in backend/.
import app from '../backend/vercel.js'

export default app
