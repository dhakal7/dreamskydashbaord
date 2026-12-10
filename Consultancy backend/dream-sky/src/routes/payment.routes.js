const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/payment.controller');
const { requireAuth } = require('../middlewares/auth.middleware');
const { requireRole } = require('../middlewares/rbac.middleware');

router.get('/outstanding-summary', requireAuth, requireRole('SUPER_ADMIN', 'FRONT_DESK', 'TEACHER'), (req, res) => paymentController.getOutstandingSummary(req, res));
router.get('/missing-enrolled', requireAuth, requireRole('SUPER_ADMIN', 'FRONT_DESK', 'TEACHER'), (req, res) => paymentController.listMissingEnrolled(req, res));
router.get('/', requireAuth, requireRole('SUPER_ADMIN', 'FRONT_DESK', 'TEACHER'), (req, res) => paymentController.listPayments(req, res));
router.post('/', requireAuth, requireRole('SUPER_ADMIN', 'FRONT_DESK'), (req, res) => paymentController.createPayment(req, res));
router.patch('/:id', requireAuth, requireRole('SUPER_ADMIN', 'FRONT_DESK'), (req, res) => paymentController.updatePayment(req, res));
router.delete('/:id', requireAuth, requireRole('SUPER_ADMIN'), (req, res, next) => paymentController.deletePayment(req, res, next));
router.post('/:id/transactions', requireAuth, requireRole('SUPER_ADMIN', 'FRONT_DESK'), (req, res) => paymentController.addTransaction(req, res));
router.post('/:id/remind', requireAuth, requireRole('SUPER_ADMIN', 'FRONT_DESK'), (req, res) => paymentController.sendPaymentReminder(req, res));

module.exports = router;
