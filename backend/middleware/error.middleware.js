// @desc    Handle 404 errors - route not found
const notFound = (req, res, next) => {
    const error = new Error(`Not Found - ${req.originalUrl}`);
    res.status(404);
    next(error);
};

// @desc    Global error handler
const errorHandler = (err, req, res, next) => {
    console.error('Error:', err.message);

    // Multer file upload errors -> return clearer status codes
    // (avoid generic 500s when a user uploads something too large)
    if (err && err.name === 'MulterError') {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
                status: 'error',
                message: 'Uploaded file is too large',
                code: 'LIMIT_FILE_SIZE'
            });
        }
        return res.status(400).json({
            status: 'error',
            message: err.message || 'Upload failed',
            code: err.code || 'MULTER_ERROR'
        });
    }

    // Fix operator precedence: if response code is still 200, default to 500.
    const statusCode = err.statusCode || (res.statusCode === 200 ? 500 : res.statusCode);

    res.status(statusCode).json({
        status: 'error',
        message: err.message,
        stack: process.env.NODE_ENV === 'production' ? null : err.stack
    });
};

module.exports = {
    notFound,
    errorHandler
};
