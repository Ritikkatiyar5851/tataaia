const { param, body, query, validationResult } = require("express-validator");

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const slug = /^[a-zA-Z0-9_-]{2,60}$/;

const check = rules => async (req,res,next)=>{
  await Promise.all(rules.map(v => v.run(req)));
  const errors = validationResult(req);
  if(!errors.isEmpty()){
    return res.status(400).json({ success:false, errors: errors.array() });
  }
  next();
};

exports.vUUID = name => check([param(name).matches(uuid)]);
exports.qUUID = name => check([query(name).matches(uuid)]);
exports.bUUID = name => check([body(name).matches(uuid)]);
exports.slug = name => check([param(name).matches(slug)]);
exports.int = name => check([param(name).isInt({min:1})]);
exports.page = () => check([query("page").optional().isInt({min:1,max:10000})]);
exports.limit = () => check([query("limit").optional().isInt({min:1,max:100})]);


exports.login = [
  body("login_id")
    .trim()
    .notEmpty()
    .isLength({ min: 3, max: 40 })
    .matches(/^[a-zA-Z0-9_.-]+$/)
    .withMessage("Invalid login id"),

  body("password")
    .notEmpty()
    .isLength({ min: 5, max: 72 })
    .matches(/^(?=.*[A-Za-z])(?=.*\d).+$/)
    .withMessage("Password must contain letters and numbers")
];

exports.createUser = check([
  body("email").isEmail(),
  body("password").isLength({min:8,max:72}),
  body("name").matches(/^[a-zA-Z ]{2,40}$/)
]);
