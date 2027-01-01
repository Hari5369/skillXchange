const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { register, login, me, logout, forgotPassword, resetPassword } = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts, please try again later',
      },
    });
  },
});

const registerSchema = {
  name: { required: true, type: 'string', min: 2, max: 80 },
  email: { required: true, type: 'string', email: true },
  password: { required: true, type: 'string', min: 8, max: 128 },
};

const loginSchema = {
  email: { required: true, type: 'string', email: true },
  password: { required: true, type: 'string', min: 1 },
};

const forgotPasswordSchema = {
  email: { required: true, type: 'string', email: true },
};

const resetPasswordSchema = {
  token: { required: true, type: 'string', min: 1 },
  password: { required: true, type: 'string', min: 8, max: 128 },
};

router.post('/register', authLimiter, validate(registerSchema), register);
router.post('/login', authLimiter, validate(loginSchema), login);
router.post('/forgot-password', authLimiter, validate(forgotPasswordSchema), forgotPassword);
router.post('/reset-password', authLimiter, validate(resetPasswordSchema), resetPassword);
router.get('/me', protect, me);
router.post('/logout', protect, logout);

module.exports = router;
