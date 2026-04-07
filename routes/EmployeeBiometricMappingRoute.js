const router = require("express").Router();
const multer = require("multer");
const {
  uploadEmployeeMappings,
  downloadEmployeeMappingSample,
  downloadCompanyEmployeesForMapping
} = require("../controllers/EmployeeMappingController");

// Multer config
const storage = multer.memoryStorage();
const upload = multer({ storage });

router.post("/upload-excel", upload.single("excelFile"), uploadEmployeeMappings);
router.get("/download-sample-excel", downloadEmployeeMappingSample);
router.get("/download-company-employees", downloadCompanyEmployeesForMapping);

module.exports = router;
