const express = require('express');
const { listNotifications, markAsRead } = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.get('/', listNotifications);
router.post('/:id/read', markAsRead);

module.exports = router;
