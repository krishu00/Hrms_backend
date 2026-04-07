const Attendance = require("../models/AttendanceModel");

const Company = require("../models/CompanyModel");

const getMonthlyAttendancePercentage = async (employeeId, month, year) => {
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59, 999);
  const totalDaysInMonth = new Date(year, month, 0).getDate();

  // 1. Fetch attendance for that employee and month
  const attendanceRecords = await Attendance.find({
    employee_Id: employeeId,
    date: { $gte: startDate, $lte: endDate },
  });

  // 2. Map attendance by date
  const attendanceMap = {};
  attendanceRecords.forEach((record) => {
    const dateKey = new Date(record.date).toISOString().split("T")[0];
    attendanceMap[dateKey] = record;
  });

  // 3. Initialize counters
  let fullDays = 0;
  let halfDays = 0;
  let weekOffDays = 0;
  let presentDays = 0;
  let absentDays = 0;

  for (let day = 1; day <= totalDaysInMonth; day++) {
    const date = new Date(year, month - 1, day);
    const dateStr = date.toISOString().split("T")[0];
    const record = attendanceMap[dateStr];

    if (record) {
      const status = record.status;

      if (status === "Week Off") {
        weekOffDays++;
      } else if (status === "Present") {
        fullDays++;
        presentDays++;
      } else if (status === "Half Day") {
        halfDays++;
      } else if (status === "Absent") {
        absentDays++;
      }
    } else {
      // No record at all for this day
      absentDays++;
    }
  }

  const totalConsideredDays = presentDays + weekOffDays + absentDays;
  const totalPresent = presentDays + weekOffDays;
  const attendancePercentage = totalConsideredDays > 0
    ? ((totalPresent / totalConsideredDays) * 100).toFixed(2)
    : "0.00";

  return {
    presentDays,
    absentDays,
    weekOffDays,
    fullDays,
    halfDays,
    attendancePercentage: Number(attendancePercentage),
  };
};

module.exports = {
  getMonthlyAttendancePercentage,
};
