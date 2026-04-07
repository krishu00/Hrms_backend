const router = require("express").Router();
const {getAllPayroleMonthWise ,addUsersPayroleCounts,freezePayrollWithAdjustments ,unfreezePayroll} = require("../controllers/PayRoleController.js")


router.get("/get_all_payroleCounts_monthwise" , getAllPayroleMonthWise)
// router.post("/add_users_payroleCounts",addUsersPayroleCounts)

router.post("/freeze-with-adjustments",freezePayrollWithAdjustments)
router.post("/unfreeze", unfreezePayroll);

module.exports = router;