const router = require("express").Router();
const {
  uploadBulkPayslips,
  downloadPayslipSample,
  getUsersPayslips,
  getSingleUsersPayslip,
  saveProcessedPayroll,
  getPayrollComparison,
  getIndividualPayslip,
  ListHeaders,
  savePayrollHeaders,
  downloadPayrollExcel,
  downloadPFReport,
  downloadPFReportText,
  downloadESICReport,
  downloadBankStatementExcel
} = require("../controllers/PayslipController");
// const multer = require("multer");
// const path = require("path");

// const storage = multer.diskStorage({
//   destination: function (req, file, cb) {
//     const uploadPath = path.join(__dirname, "..", "public", "uploads");
//     cb(null, uploadPath);
//   },
//   filename: function (req, file, cb) {
//     cb(null, Date.now() + "-" + file.originalname);
//   },
// });

// const upload = multer({ storage: storage });

// router.post(
//   "/bulk-upload/:companyCode",
//   upload.single("payslipFile"),
//   uploadBulkPayslips
// );
// router.get("/users_payslips/:companyCode", getUsersPayslips);
// router.get("/Single_users_payslips", getSingleUsersPayslip);

// router.get("/download-sample", downloadPayslipSample);
router.get("/compare_payroll", getPayrollComparison);
router.post("/save_processed_payroll", saveProcessedPayroll);
router.get("/my_payslips", getIndividualPayslip);
router.get("/list_headers", ListHeaders);
router.post("/save_payroll_headers", savePayrollHeaders);
router.get("/export_excel", downloadPayrollExcel);
router.post("/export_excel", downloadPayrollExcel);
router.get("/download-pf-report", downloadPFReport);
router.get("/download-pf-report-txt", downloadPFReportText);
router.get("/download-esic-report", downloadESICReport);
router.get("/download-bank-statement",downloadBankStatementExcel);
module.exports = router;
