const cron = require("node-cron");
const moment = require("moment");

const Attendance = require("../models/AttendanceModel");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const { fetchAndUpdateAttendance } = require("../smartOffice/Smart_Office");
const { getISTDateKey } = require("../smartOffice/attendanceUtils");

// 2 AM — mark absents ONLY if no punch-in exists
// cron.schedule("0 2 * * *", async () => {
  
  
//Run at 06:30 AM IST
cron.schedule("30 6 * * *", async () => {
  const today = getISTDateKey();

  const employees = await Employee.find({
    status: "Active",
    employee_type: "On Field",
  });

  for (const emp of employees) {
    const exists = await Attendance.findOne({
      employee_Id: emp.employee_id,
      date: today,
    });

    if (!exists) {
      await Attendance.create({
        employee_Id: emp.employee_id,
        company_code: emp.company_code,
        date: today,
        status: "Absent",
        opened: false,
      });
    }
  }

  console.log("✅ Daily absence marking completed");
});

cron.schedule("*/1 * * * *", async () => {
  try {
    console.log("🔄 [Cron] Fetching and updating attendance...");
    await fetchAndUpdateAttendance();
    console.log("✅ Attendance update completed.");
  } catch (error) {
    console.error("❌ Error during attendance sync:", error);
  }
});

console.log("✅ Attendance cron jobs initialized.");
