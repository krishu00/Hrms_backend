// routes/leaveBalanceRoutes.js
const router = require("express").Router();
const { getLeavesBalance, uploadLeaveBalanceExcel,downloadAllUsersLeaveBalanceExcel , downloadSampleLeaveBalanceExcel, getAllUsersLeaveBalance ,bulkUpdateUsersBalance} = require("../controllers/LeavesBalance");
const multer = require('multer');

// Configure multer for file uploads (storing in memory)
const upload = multer({ storage: multer.memoryStorage() });

// Route to get an employee's leave balance for the current year
router.get("/get-leaves-balance", getLeavesBalance);
router.post("/bulk_users_balanceUpdate" , bulkUpdateUsersBalance);

// Route to upload Excel for updating leave balances
router.post("/upload-excel", upload.single('excelFile'), uploadLeaveBalanceExcel);
// Route to download a sample Excel template
router.get("/download-sample-excel", downloadSampleLeaveBalanceExcel);
router.post("/get-allUsers-leave-balance" , getAllUsersLeaveBalance)
router.post("/download-allUsers-leave-balance", downloadAllUsersLeaveBalanceExcel);



module.exports = router;





// const router = require("express").Router();

// const {getLeavesBalance} = require("../controllers/LeavesBalance");

// router.get("/get-leaves-balance", getLeavesBalance);


// module.exports = router;