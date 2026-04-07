const router = require("express").Router();
const {
  punchIn,
  punchOut,
  dailyWorkingHours,
  attendanceExcel,
  getDailyAttendance,
  getMonthlyAttendance,
  getUserMonthlyPerformance,
  getAllUserAttendance,
  downloadAttendanceExcel,
  getAttendanceCountsUserwise,
  updateAttendanceStatus,
  testAttendancePercentage,
  addEmployeeMapping,
  downloadAttendanceCountsExcel
} = require("../controllers/AttendanceController");

router.post("/punch_in", punchIn);
router.put("/punch_out", punchOut);
router.get("/daily_working_hours", dailyWorkingHours);
router.get("/export_attendance", attendanceExcel);
router.get("/daily_attendance", getDailyAttendance);
router.get("/monthly_attendance", getMonthlyAttendance);
router.get("/user_attendance_performance", getUserMonthlyPerformance);
router.get("/all_user_attendance", getAllUserAttendance); 
router.patch("/update_status_entry", updateAttendanceStatus);

router.get("/test_attendance_percentage", testAttendancePercentage);


router.get("/download_allusers_attendance_report" ,downloadAttendanceExcel) ;
router.get('/attendance-counts', getAttendanceCountsUserwise);
router.get("/download_attendance_counts_excel", downloadAttendanceCountsExcel)

router.post("/employee-mapping", addEmployeeMapping);

module.exports = router;
