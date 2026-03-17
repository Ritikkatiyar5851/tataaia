const { query, body, param, validationResult } = require("express-validator");

exports.validateNewsletterId = [
  query("newsletter_id")
    .optional()
    .isUUID(4)
    .withMessage("Invalid newsletter id")
    .trim()
    .escape(),

  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }
    next();
  }
];

exports.validatePagination = [
  query("page").optional().isInt({ min: 1, max: 10000 }),
  query("limit").optional().isInt({ min: 1, max: 100 }),

  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }
    next();
  }
];

exports.validateLogin = [
  body("email").isEmail().normalizeEmail(),
  body("password").isLength({ min: 8, max: 72 }).trim().escape(),

  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, errors: errors.array() });
    }
    next();
  }
];
