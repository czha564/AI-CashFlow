// Import required dependencies
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const multer = require('multer');



// Import Supabase configuration
const { supabase } = require('./config/supabase.js');

const authMiddleware = require('./middleware/auth.middleware.js'); // Real auth middleware

// Import routes
const homeRoutes = require('./routes/home.routes');
const contractRoutes = require('./routes/contract.routes');
const cashflowRoutes = require('./routes/analytics/cashflow');
const customersRoutes = require('./routes/customers.routes');
const projectsRoutes = require('./routes/projects.routes');
const extractRoutes = require('./routes/extract.routes'); const mobileUploadRoutes = require('./routes/mobileUpload.routes');

// Import mobile upload controller for unprotected route
const { uploadFromMobile } = require('./controllers/mobileUpload.controller');


// Import error middleware
const { notFound, errorHandler } = require('./middleware/error.middleware');

// Initialize express app
const app = express();

// Rate limiting configuration (more lenient in development)
const isDevelopment = process.env.NODE_ENV !== 'production';

const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000);
// NOTE: production defaults are intentionally lenient to avoid "partial data" symptoms from concurrent page loads.
// Tune down via env if/when you need stricter protection.
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX || (isDevelopment ? 10000 : 5000));
const RATE_LIMIT_STRICT_MAX = Number(process.env.RATE_LIMIT_STRICT_MAX || (isDevelopment ? 1000 : 200));

const makeRateLimitHandler = () => (req, res /*, next */) => {
    // express-rate-limit already sets Retry-After and RateLimit-* headers when standardHeaders=true
    res.status(429).json({
        error: 'Too many requests',
        message: 'Too many requests from this IP, please try again later.',
        path: req.path
    });
};

const generalLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_MAX,
    standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
    legacyHeaders: false, // Disable the `X-RateLimit-*` headers
    handler: makeRateLimitHandler()
});

// Stricter rate limiter for file uploads and resource-intensive endpoints
const strictLimiter = rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_STRICT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: makeRateLimitHandler()
});

// Middleware setup
app.use(helmet()); // Security headers

// CORS
// - In production, frontend is typically served via nginx in the same origin and proxies /api -> backend.
// - If deploying frontend/backend separately, set FRONTEND_URL or CORS_ORIGINS (comma-separated).
const explicitOrigins = (process.env.CORS_ORIGINS || process.env.FRONTEND_URL || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
const defaultDevOrigins = ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:3002'];
const allowedOrigins = explicitOrigins.length ? explicitOrigins : defaultDevOrigins;

app.use(cors({
    origin: (origin, cb) => {
        // allow non-browser callers (curl/server-to-server) with no Origin header
        if (!origin) return cb(null, true);
        if (allowedOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
    },
    credentials: true
})); // Cross-origin requests
app.use(express.json()); // Parse JSON bodies
app.use(express.urlencoded({ extended: true })); // Parse URL-encoded bodies
app.use(morgan('dev')); // Request logging
app.use(compression()); // Response compression

// Apply general rate limiting to all routes
app.use(generalLimiter);

// Public routes (no authentication required)
app.get('/', (req, res) => {
    res.json({
        status: 'success',
        message: 'CashFlow AI API is running',
        version: '1.0.0',
        timestamp: new Date().toISOString()
    });
});

app.get('/health', (req, res) => {
    res.json({
        status: 'success',
        message: 'Server is healthy',
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
    });
});

// Test Supabase connection (public for testing)
app.get('/test-db', async (req, res) => {
    const { data, error } = await supabase.from('users').select('*').limit(1);
    if (error) res.status(500).json({ error: error.message });
    else res.json({ data });
});

// Unprotected mobile upload route (no auth required)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});
app.post('/api/mobile-upload/sessions/:sessionId/upload', upload.single('file'), uploadFromMobile);

// Apply authentication middleware to all API routes
app.use(authMiddleware);

// Protected API Routes (require authentication)
app.use('/api/home', homeRoutes);
// app.use('/api/auth', authRoutes); // TODO: Implement auth routes
app.use('/api/contract', contractRoutes);
app.use('/api/analytics/cashflow', cashflowRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/mobile-upload', mobileUploadRoutes);
// File upload endpoint has stricter rate limiting
app.use('/api/extract', strictLimiter, extractRoutes);

// 404 handler for unknown routes
app.use(notFound);

// Global error handler (must be last)
app.use(errorHandler);

// Start server
const PORT = process.env.PORT || 3001;
const server = app.listen(PORT, () => {
    console.log(`
    CashFlow AI Server Started!
    Environment: ${process.env.NODE_ENV || 'development'}
    Port: ${PORT}
    URL: http://localhost:${PORT}
  `);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
    console.error('Unhandled Promise Rejection:', err);
    server.close(() => process.exit(1));
});

module.exports = app;
