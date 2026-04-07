const router = require("express").Router();

const {
  addLeaveTemplate,
  getAllLeaveTemplate,deleteLeaveTemplate,editLeaveTemplate,getLeaveTemplateByEmployeeId
} = require("../controllers/LeaveTemplateController.js");

router.post("/add_leave_template", addLeaveTemplate);
router.get("/get_all_leave_templates", getAllLeaveTemplate);
router.get("/employee/:employeeId", getLeaveTemplateByEmployeeId);

router.put("/edit/:id", editLeaveTemplate);
router.delete("/delete/:id", deleteLeaveTemplate);
module.exports = router;
