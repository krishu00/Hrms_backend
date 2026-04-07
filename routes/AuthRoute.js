const router = require("express").Router();
const { authMiddleware } = require("../middlewares/AuthMiddleware");
const multer = require("multer");
const path = require("path");
const emailTemplatesRoute = require("../routes/EmailTemplateRoute");
const templatesRoute = require("../routes/TemplatesRoute");
const RequestRoute = require("../routes/RequestRoute");
const companyRoute = require("../routes/CompanyRoute");
const groupRoute = require("../routes/GroupRoute");
const assetRoute = require("../routes/AssetRoute");
const LeaveRoute = require("../routes/LeavesRoute");
const attendanceRoute = require("../routes/AttendanceRoute");
const GeneralHoliday = require("../routes/GeneralHolidays");
const WeeklyHolidays = require("../routes/WeeklyHolidays");
const CollectionCategory = require("../routes/CollectionCategoryRoute");
const {
  login,
  logout,
  authCheck,
  forgotPassword,
  resetPassword,
  changeFirstPassword,
} = require("../controllers/AuthenticationController");
const LeavesBalanceRoute = require("../routes/LeavesBalanceRoute");
const { approveOrReject, revoke } = require("../controllers/ApproveController");
const { getRequestDetails } = require("../controllers/RequestHandleController");
const ExcelController = require("../controllers/ExcelController");
const CompanyRoute = require("../routes/CompanyRoute");
const LoginRequestController = require("../controllers/LoginRequestController");
const PolicyController = require("../controllers/PolicyController");
const ApproveRequest = require("../routes/AcceptedRequest");
const SalaryComponentRoute = require("../routes/SalaryComponentRoute");
const PayAdjustmentRoute = require("../routes/PayAdjustmentRoute")
const SalaryTemplate = require("../routes/SalaryTemplateRoute");
const ctcRoutes = require("../routes/ctcRoutes");
const LinkBiometric = require("../routes/EmployeeBiometricMappingRoute");
const LeaveTemplate = require("../routes/LeaveTemplateRoute");
const Payslips = require("../routes/PayslipsRoute");
const { uploadBulkPayslips } = require("../controllers/PayslipController");

const { approveOrRejectByToken } = require("../controllers/ApproveController");
const {
  getRequestDetailsByToken,
} = require("../controllers/RequestHandleController");

const Payrole = require("../routes/PayRoleRoute");
// Configure multer storage
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadPath = path.join(__dirname, "..", "public", "uploads");
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});

const upload = multer({ storage: storage });
router.post("/login", login);
router.post("/logout", logout);
router.get("/auth-check", authCheck);
router.post("/forgot_password", forgotPassword);
router.post("/reset_password", resetPassword);
router.post("/first_time_password", changeFirstPassword);

router.use("/company", authMiddleware, companyRoute);
router.use("/group", authMiddleware, groupRoute);
router.use("/templates", authMiddleware, templatesRoute);

// ✅ 1. PUBLIC ROUTES (NO AUTH)
router.get("/public/request/:token", getRequestDetailsByToken);

router.post("/public/request/:token/action", approveOrRejectByToken);

router.use("/request", authMiddleware, RequestRoute);
// router.get("/request/:id", getRequestDetails);

router.put("/approve-or-reject/:id", approveOrReject);
router.put("/revoke/:id", authMiddleware, revoke);
router.use("/email_templates", authMiddleware, emailTemplatesRoute);
router.use("/company", authMiddleware, CompanyRoute);
router.use("/pay_adjustment", authMiddleware , PayAdjustmentRoute)
router.use("/salary-component", authMiddleware, SalaryComponentRoute);
router.use("/salary-template", authMiddleware, SalaryTemplate);
router.use("/ctc-structure", authMiddleware, ctcRoutes);
router.use("/asset", assetRoute);
router.use("/payslip", authMiddleware, Payslips);
// router.post("/bulk-upload_payslip", uploadBulkPayslips);
router.post(
  "bulk_payslip/bulk-upload/:companyCode",
  upload.single("payslipFile"),
  uploadBulkPayslips,
);
//Attendance route
router.use("/attendance", authMiddleware, attendanceRoute);
//General Holidays route
router.use("/general-holidays", GeneralHoliday);
//Weekly Holidays route
router.use("/weekly-holidays", WeeklyHolidays);
// Collection Category route
router.use("/collection-category", CollectionCategory);
// leave balance route
router.use("/leaves-balance", authMiddleware, LeavesBalanceRoute);
// Leave route
router.use("/leaves", authMiddleware, LeaveRoute);
router.use("/leave_template", authMiddleware, LeaveTemplate);
router.use("/leave_accepted_report", authMiddleware, ApproveRequest);
// link biometric route
router.use("/link-biometric", authMiddleware, LinkBiometric);
//Policy route
router.post("/create-policy", authMiddleware, PolicyController.addPolicy);
router.delete(
  "/delete-policy/:companyCode",
  authMiddleware,
  PolicyController.deletePolicy,
);
router.get(
  "/get-all-policies",
  authMiddleware,
  PolicyController.showAllPolicies,
);
router.put(
  "/update-policy/:companyCode",
  authMiddleware,
  PolicyController.updatePolicy,
);
router.get(
  "/getPerticularPolicy/:companyCode",
  authMiddleware,
  PolicyController.getPerticularPolicy
);
// Excel routes
router.post(
  "/upload-excel",
  upload.single("excelFile"),
  ExcelController.uploadExcelFile,
);
router.post("/create-excel", ExcelController.createExcelFile);
router.get("/download-excel/:companyCode", ExcelController.downloadExcel); //To download employee details from the database using company code
router.get("/excel-template", ExcelController.excelTemplate); //To download the excel template for User creation in bulk
router.post(
  "/upload-bulk/:companyCode",
  upload.single("file"),
  ExcelController.uploadBulk,
); //To store the user data in the database from the exel file in bulk
// router.post('/read_upload', ExcelController.readUpload )
router.post("/read_upload", upload.single("file"), ExcelController.readUpload);
// download sample for general holidays and weekly holidays
router.get(
  "/download-sample-general-holidays",
  ExcelController.downloadSampleGeneralHolidays,
);
router.get(
  "/download-sample-weekly-holidays",
  ExcelController.downloadSampleForWeekOff,
);
router.post(
  "/upload_bulk_weekOff/:companyCode",
  upload.single("file"),
  ExcelController.uploadBulkWeekOff,
); //To store the user data in the database from the exel file in bulk

router.post(
  "/upload_bulk_generalHolidays/:companyCode",
  upload.single("file"),
  ExcelController.uploadBulkGeneralHolidays,
); //To store the user data in the database from the exel file in bulk
// Bulk upload route
// router.post('/-upload/:companyCode', upload.single('excelFile'), CompanyController.getEmployeeinBulk);
//Login Request
router.post("/loginRequest", LoginRequestController.loginRequest);
router.get("/getAllLoginRequest", LoginRequestController.showAllLoginRequest);
router.get(
  "/getLoginRequestById/:id",
  LoginRequestController.getLoginRequestById,
);
router.delete(
  "/deleteLoginRequest/:id",
  LoginRequestController.deleteLoginRequestById,
);

router.use("/payrole", authMiddleware, Payrole);

module.exports = router;
