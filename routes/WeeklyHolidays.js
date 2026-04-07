const router = require("express").Router();
const {
  addRule,
  getRules,
  removeRule,
} = require("../controllers/WeeklyHolidays.js");
    
router.post("/add-rule", addRule);
router.get("/get-rules", getRules);
router.delete("/delete-rule/:id", removeRule);

module.exports = router;
