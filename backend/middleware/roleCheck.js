/**
 * Role-based access control middleware.
 * Must be used after authMiddleware.protect.
 *
 * Example: router.get('/admin-only', protect, roleCheck('admin'), handler);
 */
const roleCheck = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Access forbidden. Allowed roles: ${allowedRoles.join(', ')}`,
      });
    }

    next();
  };
};

module.exports = { roleCheck };
