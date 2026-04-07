const router = require("express").Router();
const multer = require("multer");
const upload = multer({ dest: "uploads/" });

const {
  downloadSalaryAdjustmentExcel,
  uploadSalaryPayAdjustment,
  saveEmployeeAdjustment,
  getPayAdjustments,
  getVariableComponents,
  deleteAdjustmentRow
} = require("../controllers/PayAdjustmentController");

// Routes
router.get("/download_salaryAdjustment", downloadSalaryAdjustmentExcel);
router.post(
  "/upload_payAdjustment",
  upload.single("file"),
  uploadSalaryPayAdjustment,
);

// New Routes for Manual Entry & Display
router.post("/save_employee_adjustment", saveEmployeeAdjustment);
router.get("/get_adjustments", getPayAdjustments);
router.get("/get_variable_components", getVariableComponents);
router.post("/delete_adjustment_row", deleteAdjustmentRow); 

module.exports = router;
