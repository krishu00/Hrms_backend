const express = require("express");
const router = express.Router();
const multer = require("multer"); 
const upload = multer({ dest: "uploads/" });
const {
  createCTCStructure,
  previewBreakup,
  calculateUserMonthlySalary,
  getAllEmployeeSalaries,
  downloadBulkCTCTemplate,
  previewBulkCTCUpload,
  confirmAndSaveBulkCTC,
  calculateDynamicPayroll,
  getAllEmployeeVariableSalaries
} = require("../controllers/ctcController");

router.post("/single_user_ctc_structure", createCTCStructure);
router.get("/preview_ctc/:templateId/:ctc", previewBreakup);
router.post("/calculate-monthly-salary", calculateUserMonthlySalary);

router.get("/get_all_employee_salaries", getAllEmployeeSalaries);
router.get("/get_all_employee_variable_salaries", getAllEmployeeVariableSalaries);

router.post("/calculate_dynamic_payroll", calculateDynamicPayroll);

router.get("/download_bulk_ctc_template", downloadBulkCTCTemplate);
router.post("/preview_bulk_ctc", upload.single("file"), previewBulkCTCUpload);
router.post("/confirm_bulk_ctc", confirmAndSaveBulkCTC);

module.exports = router;
