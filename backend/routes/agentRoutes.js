const express = require('express');
const {
  runCustomerAutopilot,
  getProactiveBookingDraft,
  confirmAgentDraftBooking,
  getProviderAgentCopilot,
  applyProviderCopilotSettings,
} = require('../controllers/agentController');
const { protect } = require('../middleware/authMiddleware');
const { roleCheck } = require('../middleware/roleCheck');

const router = express.Router();

// Customer Agentic AI Orchestrator ("SkillBridge Autopilot")
router.post('/autopilot', protect, roleCheck('customer'), runCustomerAutopilot);
router.get('/proactive-draft', protect, roleCheck('customer'), getProactiveBookingDraft);
router.post('/confirm-booking', protect, roleCheck('customer'), confirmAgentDraftBooking);

// Multi-Agent Collaboration: Provider-Side AI Copilot
router.get('/provider-copilot', protect, roleCheck('provider'), getProviderAgentCopilot);
router.post('/provider-copilot/apply', protect, roleCheck('provider'), applyProviderCopilotSettings);

module.exports = router;
