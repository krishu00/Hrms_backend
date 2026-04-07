const { Mongoose } = require("mongoose");
const { default: mongoose } = require("mongoose");
const moment = require("moment");
const geolib = require("geolib");
const ExcelJS = require("exceljs");
const Attendance = require("../models/AttendanceModel");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const Policy = require("../models/PolicyModel");
const Request = require("../models/RequestModel");
const LeaveRequest = require("../models/RequestModel");
const WeeklyHoliday = require("../models/WeeklyHolidays");
const GeneralHolidays = require("../models/GeneralHolidays");
const PayrollAttendance = require("../models/PayRoleModel");
const EmployeeIdToNameMapping = require("../models/EmployeeIdToNameMapping");
const { getMonthlyAttendancePercentage } = require("../util/AttendanceUtils");
const {
  toIST,
  nowUTC,
  getISTDateKey,
  hoursBetween,
} = require("../smartOffice/attendanceUtils");

async function getTodayAttendance(employeeId, companyCode) {
  const dateKey = getISTDateKey();

  let entry = await Attendance.findOne({
    employee_Id: employeeId,
    company_code: companyCode,
    date: dateKey,
  });

  if (!entry) {
    entry = await Attendance.create({
      employee_Id: employeeId,
      company_code: companyCode,
      date: dateKey,
      status: "Absent",
      opened: true,
    });
  }

  return entry;
}

module.exports.punchIn = async (req, res) => {
  try {
    const employeeId = req.cookies.employee_id;
    const companyCode = req.cookies.companyCode;
    const data = req.body?.data;

    const employee = await Employee.findOne({ employee_id: employeeId });
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }

    if (employee.employee_type === "In Company") {
      return res.status(403).json({
        success: false,
        message: "Punch-in not allowed for In Company employees",
      });
    }

    const entry = await getTodayAttendance(employeeId, companyCode);

    if (entry.punch_in_time) {
      return res.status(400).json({
        success: false,
        message: "Already punched in",
      });
    }

    entry.punch_in_time = nowUTC(); // ✅ UTC
    entry.punch_in_device = data?.device;
    entry.punch_in_time_latitude_coordinates = data?.latitude;
    entry.punch_in_time_longitude_coordinates = data?.longitude;
    entry.status = "Missed Punch-Out";
    entry.opened = true;

    await entry.save();

    return res.status(201).json({
      success: true,
      message: "Punched in successfully",
      data: {
        punch_in_time: toIST(entry.punch_in_time), // ✅ DISPLAY ONLY
        status: entry.status,
      },
    });
  } catch (err) {
    console.error("Punch In Error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

module.exports.punchOut = async (req, res) => {
  try {
    const employeeId = req.cookies.employee_id;
    const companyCode = req.cookies.companyCode;
    const data = req.body?.data;

    const policy = await Policy.findOne({ company_code: companyCode });
    if (!policy) {
      return res.status(404).json({
        success: false,
        message: "Policy not found",
      });
    }

    // 🔹 Fetch today's open attendance entry
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const entry = await Attendance.findOne({
      employee_Id: employeeId,
      company_code: companyCode,
      date: today,
      opened: true,
    });

    if (!entry) {
      return res.status(404).json({
        success: false,
        message: "No active punch-in found",
      });
    }

    if (!entry.punch_in_time) {
      return res.status(400).json({
        success: false,
        message: "Punch-in missing",
      });
    }

    const now = nowUTC();

    // Prevent earlier punch-out overwrite
    if (entry.punch_out_time && now <= entry.punch_out_time) {
      return res.status(200).json({
        success: true,
        message: "Punch-out already recorded",
        data: {
          punch_out_time: toIST(entry.punch_out_time),
          working_hours: entry.working_hours,
          status: entry.status,
        },
      });
    }

    // Update punch-out
    entry.punch_out_time = now;
    // entry.opened = false;
    entry.opened = true;

    entry.punch_out_time_latitude_coordinates = data?.latitude;
    entry.punch_out_time_longitude_coordinates = data?.longitude;
    entry.punch_out_device = data?.device;

    const workingHours = hoursBetween(
      entry.punch_in_time,
      entry.punch_out_time,
    );

    entry.working_hours = workingHours;

    const fullDayHours = policy.working_hours;
    const halfDayHours = fullDayHours / 2;

    if (workingHours < halfDayHours) {
      entry.status = "Absent";
    } else if (workingHours < fullDayHours) {
      entry.status = "Half Day";
    } else {
      entry.status = "Present";
    }

    await entry.save();

    return res.status(200).json({
      success: true,
      message: "Punched out successfully",
      data: {
        punch_out_time: toIST(entry.punch_out_time),
        working_hours: entry.working_hours,
        status: entry.status,
      },
    });
  } catch (err) {
    console.error("Punch Out Error:", err);
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

module.exports.dailyWorkingHours = async (req, res) => {
  try {
    const { month, year } = req.query;
    const employeeId = req.cookies.employee_id;
    // Fetch the attendance data for the given month and year
    const attendanceRecords = await Attendance.find({
      employee_Id: employeeId,
      date: {
        $gte: new Date(year, month - 1, 1), // Start of the month
        $lt: new Date(year, month, 1), // End of the month
      },
    }).sort({ date: 1 });
    // Map the data to calculate daily working hours
    const workingHoursPerDay = attendanceRecords.map((record) => {
      if (record.punch_in_time && record.punch_out_time) {
        const total_hours =
          Math.abs(
            new Date(record.punch_out_time) - new Date(record.punch_in_time),
          ) /
          (1000 * 60 * 60);
        const hours = Math.floor(total_hours);
        const decimal_part = total_hours - hours;
        const minutes = Math.round(decimal_part * 60);
        // const decimal_hours = hours + minutes / 60;
        const formatted_minutes =
          minutes < 10 ? "0" + minutes : String(minutes);

        const decimal_hours = `${hours}.${formatted_minutes}`;

        const date = record.date.getDate();
        return { date, decimal_hours };
      }
      return { date: record.date.getDate(), decimal_hours: 0 }; // If no punch out, 0 hours
    });
    return res.status(200).json({
      success: true,
      workingHoursPerDay,
    });
  } catch (error) {
    console.error("Error fetching working hours", error);
    res.status(500).json({
      message: "Error fetching working hours",
    });
  }
};

module.exports.attendanceExcel = async (req, res) => {
  try {
    const { company_code, startDate, endDate } = req.query;

    // Query data from MongoDB based on company_code and date range
    const attendanceRecords = await Attendance.find({
      company_code: company_code,
      date: {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      },
    }).sort({ employee_Id: 1, date: 1 });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Attendance");

    // Add header row
    worksheet.columns = [
      { header: "Employee ID", key: "employee_Id", width: 15 },
      { header: "Date", key: "date", width: 15 },
      { header: "Punch In Time", key: "punch_in_time", width: 20 },
      { header: "Punch Out Time", key: "punch_out_time", width: 20 },
      { header: "Daily Working Hours", key: "working_hours", width: 15 },
      { header: "Status", key: "status", width: 10 },
      { header: "Punch In Location", key: "punch_in_location", width: 25 },
      { header: "Punch Out Location", key: "punch_out_location", width: 25 },
    ];

    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true }; // Make the font bold
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
      };
    });

    // Append each record to the worksheet
    attendanceRecords.forEach((record) => {
      worksheet.addRow({
        employee_Id: record.employee_Id,
        date: new Date(record.date).toLocaleDateString(),
        punch_in_time: new Date(record.punch_in_time).toLocaleTimeString(),
        punch_out_time: new Date(record.punch_out_time).toLocaleTimeString(),
        working_hours: record.working_hours,
        status: record.status,
        punch_in_location:
          `https://maps.google.com/?q=${record.punch_in_time_latitude_coordinates},${record.punch_in_time_longitude_coordinates}` ||
          "N/A", // Location handling
        punch_out_location:
          `https://maps.google.com/?q=${record.punch_out_time_latitude_coordinates},${record.punch_out_time_longitude_coordinates}` ||
          "N/A", // Location handling
      });
    });

    // Set headers for Excel file download
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=attendance_${company_code}_${startDate}_to_${endDate}.xlsx`,
    );

    // Write the file to the response
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Error exporting attendance data:", error);
    res.status(500).send("Server error");
  }
};

module.exports.getDailyAttendance = async (req, res) => {
  try {
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;
    const { date } = req.query;
    const formattedDate = new Date(date);
    const startDate = new Date(formattedDate);
    const endDate = new Date(formattedDate);
    endDate.setHours(23, 59, 59, 999);

    if (!date) {
      return res.status(400).json({
        message: "Date is required",
        success: false,
      });
    }
    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res.status(404).json({
        message: "Company not found",
        success: false,
      });
    }
    const employee = await Employee.findOne({
      employee_id: employeeId,
    });
    // const employee = company.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );

    if (!employee) {
      return res.status(404).json({
        message: "Employee not found",
        success: false,
      });
    }

    const data = await Attendance.find({
      date: { $gte: startDate, $lte: endDate },
      employee_Id: employeeId,
    });
    if (data && data.length > 0) {
      res.status(200).json(data);
    } else {
      res.status(200).send("Absent");
    }
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error in getting Requests", error: error.message });
  }
};

const formatDateKey = (dateObj) => {
  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, "0");
  const dd = String(dateObj.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

module.exports.getMonthlyAttendance = async (req, res) => {
  try {
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;
    const { date } = req.query; // YYYY-MM

    if (!date) {
      return res
        .status(400)
        .json({ success: false, message: "Date (YYYY-MM) is required" });
    }

    const [yearStr, monthStr] = date.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);

    if (!year || !month || month < 1 || month > 12) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid date format. Use YYYY-MM" });
    }

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59, 999);

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found" });
    }

    const employee = await Employee.findOne({
      company_id: company._id,
      employee_id: employeeId,
    }).lean();

    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }

    // ✅ Attendance of month
    const attendance = await Attendance.find({
      date: { $gte: startDate, $lte: endDate },
      employee_Id: employeeId,
    })
      .sort({ date: 1 })
      .lean();

    // ✅ Holidays (directly fetch based on company policy)
    const policy = await Policy.findOne({ company_code: companyCode }).lean(); // <-- make sure you have this model
    let holidayList = [];

    if (policy?.holiday_template) {
      const holidayGroup = await GeneralHolidays.findById(
        policy.holiday_template,
      ).lean();
      holidayList = holidayGroup?.leaves || [];
    }

    // ===========================
    // ✅ WEEKOFF DATE GENERATION
    // ===========================
    const weekly_off = employee.weekly_off || [];
    const getWeekOfMonth = (d) => {
      const firstDay = new Date(d.getFullYear(), d.getMonth(), 1);
      const offset = firstDay.getDay();
      return Math.ceil((d.getDate() + offset) / 7); // 1..5
    };

    const isWeekOffDate = (dateToCheck) => {
      const dayName = dateToCheck.toLocaleDateString("en-US", {
        weekday: "long",
      });
      const weekNumber = getWeekOfMonth(dateToCheck);
      return weekly_off.some((rule) => {
        const weeks = Array.isArray(rule.weekNumbers) ? rule.weekNumbers : [];
        const matchesDay = rule.day_off === dayName;
        const matchesWeek = weeks.length === 0 || weeks.includes(weekNumber);
        return matchesDay && matchesWeek;
      });
    };

    const getWeekOffType = (dateToCheck) => {
      const dayName = dateToCheck.toLocaleDateString("en-US", {
        weekday: "long",
      });
      const weekNumber = getWeekOfMonth(dateToCheck);

      const found = weekly_off.find((rule) => {
        const weeks = Array.isArray(rule.weekNumbers) ? rule.weekNumbers : [];
        return (
          rule.day_off === dayName &&
          (weeks.length === 0 || weeks.includes(weekNumber))
        );
      });

      return found?.offType || "Full Day";
    };

    // attendance map (fast lookup)
    const attendanceMap = new Map();
    attendance.forEach((a) => {
      const key = formatDateKey(new Date(a.date));
      attendanceMap.set(key, a);
    });

    // holiday map
    const holidayMap = new Map();
    holidayList.forEach((h) => {
      const key = formatDateKey(new Date(h.holiday_date));
      holidayMap.set(key, h.holiday_name);
    });

    // ✅ Build calendar response
    const totalDays = new Date(year, month, 0).getDate();
    const calendar = {};

    for (let day = 1; day <= totalDays; day++) {
      const d = new Date(year, month - 1, day);
      const key = formatDateKey(d);

      const attendanceItem = attendanceMap.get(key);
      const holidayName = holidayMap.get(key);

      // 1) Holiday
      if (holidayName) {
        calendar[key] = {
          status: "Holiday",
          label: holidayName,
          color: "#ffebcd",
        };
        continue;
      }

      // 2) WeekOff
      const weekOff = isWeekOffDate(d);
      if (weekOff) {
        calendar[key] = {
          status: "Week-Off",
          offType: getWeekOffType(d),
          color: "#f0f0f0",
          inTime: attendanceItem?.punch_in_time || null,
          outTime: attendanceItem?.punch_out_time || null,
          working_hours: attendanceItem?.working_hours || 0,
        };
        continue;
      }

      // 3) Attendance
      if (attendanceItem) {
        calendar[key] = {
          status: attendanceItem.status || "Present",
          working_hours: attendanceItem.working_hours || 0,
          punch_in_time: attendanceItem.punch_in_time || null,
          punch_out_time: attendanceItem.punch_out_time || null,
        };
        continue;
      }

      // 4) Absent
      calendar[key] = {
        status: "Absent",
        color: "#facdb9",
      };
    }

    return res.status(200).json({
      success: true,
      month: date,
      employee: {
        employee_id: employee.employee_id,
        name: employee.employee_details?.name,
        weekly_off_rule_id: employee.weekly_off_rule_id,
        weekly_off_rule_name: employee.weekly_off_rule_name,
      },
      calendar,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Error in monthly dashboard",
      error: error.message,
    });
  }
};

module.exports.getUserMonthlyPerformance = async (req, res) => {
  try {
    const employeeId = req.cookies.employee_id;
    const { month, year } = req.query;

    if (!month || !year) {
      return res
        .status(400)
        .json({ message: "Month and year are required", success: false });
    }

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59, 999);

    const attendanceRecords = await Attendance.find({
      employee_Id: employeeId,
      date: { $gte: startDate, $lte: endDate },
    });

    if (!attendanceRecords.length) {
      return res
        .status(200)
        .json({ message: "No attendance records found", success: true });
    }

    let totalWorkingDays = 0;
    let totalHalfDays = 0;
    let totalWorkingSeconds = 0;
    let onTimeCoun = 0;
    let lateCoun = 0;

    const punchDataFilter = attendanceRecords.filter(
      ({ punch_in_time, punch_out_time }) =>
        punch_in_time !== null && punch_out_time == null,
    );
    // let missPunch = attendanceRecords.length - punchDataFilter.length;
    const missPunchRecords = punchDataFilter.map((punchdata) => {
      const punchIn = punchdata.punch_in_time
        ? new Date(punchdata.punch_in_time).toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
          })
        : null;
      const punchOut = punchdata.punch_out_time
        ? new Date(punchdata.punch_out_time).toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
          })
        : null;

      if (punchIn == punchOut || punchOut === null) {
        return "N/A"; // Mark as a missed punch
      }

      return punchIn || punchOut || "N/A";
    });

    let missPunch = 0;

    // Count only the "N/A" values
    missPunchRecords.forEach((time) => {
      if (time === "N/A") {
        missPunch++;
      }
    });

    attendanceRecords.forEach((record) => {
      let totalMinutes = record.working_hours * 60;
      if (totalMinutes >= 510) totalWorkingDays++;
      else if (totalMinutes >= 240 && totalMinutes < 480) totalHalfDays++;

      if (record.punch_in_time && record.punch_out_time) {
        totalWorkingSeconds +=
          Math.abs(
            new Date(record.punch_out_time) - new Date(record.punch_in_time),
          ) / 1000;
      }
    });

    attendanceRecords.forEach(({ punch_in_time }) => {
      if (punch_in_time) {
        const [hour, minute] = new Date(punch_in_time)
          .toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
          })
          .split(":")
          .map(Number);
        const totalMinutes = hour * 60 + minute;
        if (totalMinutes >= 510 && totalMinutes <= 630) onTimeCoun++;
        else if (totalMinutes >= 631 && totalMinutes <= 960) lateCoun++;
      }
    });

    const totalHours = Math.floor(totalWorkingSeconds / 3600);
    const totalMinutes = Math.floor((totalWorkingSeconds % 3600) / 60);
    const totalSeconds = Math.floor(totalWorkingSeconds % 60);

    const validWorkingDays = onTimeCoun + lateCoun;

    const onTimePercentage = (
      (onTimeCoun / (validWorkingDays || 1)) *
      100
    ).toFixed();
    const latePercentage = (
      (lateCoun / (validWorkingDays || 1)) *
      100
    ).toFixed();

    return res.status(200).json({
      success: true,
      totalWorkingDays: validWorkingDays,
      totalHalfDays,
      missPunch,
      onTimePercentage,
      latePercentage,
      totalHours,
      totalMinutes,
      totalSeconds,
    });
  } catch (error) {
    console.error("Error fetching monthly performance:", error);
    res.status(500).json({
      message: "Error fetching monthly performance",
      error: error.message,
    });
  }
};

module.exports.testAttendancePercentage = async (req, res) => {
  try {
    const employeeId = req.cookies.employee_id;
    const { month, year } = req.query;

    if (!month || !year) {
      return res.status(400).json({
        success: false,
        message: "Month and year are required",
      });
    }

    const percentage = await getMonthlyAttendancePercentage(
      employeeId,
      month,
      year,
    );
    const result = await getMonthlyAttendancePercentage(
      employeeId,
      month,
      year,
    );

    res.status(200).json({
      success: true,
      employeeId,
      month,
      year,
      attendancePercentage: percentage + "%",
      result,
    });
  } catch (error) {
    console.error("Error checking attendance %:", error);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};
module.exports.getAllUserAttendance = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      companyCode,
      page = 1,
      search = "",
    } = req.query;

    const LIMIT = 20;
    const parsedPage = Number(page);
    const currentPage =
      Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

    if (!startDate || !endDate || !companyCode) {
      return res.status(400).json({
        message: "Start Date, End Date, and Company Code are required.",
        success: false,
      });
    }

    const queryStartDate = new Date(`${startDate}T00:00:00.000Z`);
    const queryEndDate = new Date(`${endDate}T23:59:59.999Z`);

    if (isNaN(queryStartDate) || isNaN(queryEndDate)) {
      return res.status(400).json({
        message: "Invalid date format. Use YYYY-MM-DD.",
        success: false,
      });
    }

    /* --------------------------------------------------
       1) FIND COMPANY
    -------------------------------------------------- */
    const company = await Company.findOne({
      company_code: Number(companyCode),
    });

    if (!company) {
      return res.status(404).json({
        message: "Company not found.",
        success: false,
      });
    }

    const CompanyId = new mongoose.Types.ObjectId(company._id);
    const searchQuery = search
      ? {
          $or: [
            { employee_id: { $regex: search, $options: "i" } },
            { "employee_details.name": { $regex: search, $options: "i" } },
          ],
        }
      : {};

    /* --------------------------------------------------
       2) FETCH EMPLOYEES
    -------------------------------------------------- */
    const allEmployees = await Employee.find({
      company_id: CompanyId,
      ...searchQuery,
    })
      .select(
        "employee_id employee_details official_details weekly_off weekly_off_rule_id weekly_off_rule_name",
      )
      .lean();
    const totalUsers = allEmployees.length;
    const totalPages = Math.ceil(totalUsers / LIMIT);
    const employees = allEmployees.slice(
      (currentPage - 1) * LIMIT,
      currentPage * LIMIT,
    );

    if (!employees || employees.length === 0) {
      return res.status(200).json({
        message: "No employees found",
        success: true,
        data: { attendance: [] },
      });
    }

    /* --------------------------------------------------
       HELPERS
    -------------------------------------------------- */
    const normalizeId = (id) =>
      String(id || "")
        .trim()
        .toUpperCase();
    const normalizeDate = (d) => new Date(d).toISOString().split("T")[0];

    // Generate all dates within range
    const getDateRange = (start, end) => {
      const dates = [];
      const cur = new Date(start);
      while (cur <= end) {
        dates.push(new Date(cur));
        cur.setDate(cur.getDate() + 1);
      }
      return dates;
    };

    const getWeekOfMonth = (date) => {
      const firstDay = new Date(date.getFullYear(), date.getMonth(), 1);
      const offset = firstDay.getDay(); // 0=Sun..6=Sat
      return Math.ceil((date.getDate() + offset) / 7); // 1..5
    };

    const getDayName = (date) =>
      date.toLocaleDateString("en-US", { weekday: "long" });

    const getWeekOffDetails = (employee, dateObj) => {
      const weeklyOff = Array.isArray(employee.weekly_off)
        ? employee.weekly_off
        : [];

      const dayName = getDayName(dateObj); // Sunday
      const weekNumber = getWeekOfMonth(dateObj); // 1..5

      const found = weeklyOff.find((rule) => {
        const weeks = Array.isArray(rule.weekNumbers) ? rule.weekNumbers : [];
        const matchDay = rule.day_off === dayName;
        const matchWeek = weeks.length === 0 || weeks.includes(weekNumber);
        return matchDay && matchWeek;
      });

      if (!found) return { isWeekOff: false };

      return {
        isWeekOff: true,
        weekOffType: found.offType || "Full Day",
      };
    };

    /* --------------------------------------------------
       3) FETCH ATTENDANCE FOR RANGE (ALL USERS)
    -------------------------------------------------- */
    const attendanceData = await Attendance.find({
      // company_code: Number(companyCode),
      date: { $gte: queryStartDate, $lte: queryEndDate },
    }).lean();

    // Map attendance: empId_date -> record
    const attendanceMap = new Map();
    attendanceData.forEach((att) => {
      const empId = normalizeId(att.employee_Id);
      const dateKey = normalizeDate(att.date);
      attendanceMap.set(`${empId}_${dateKey}`, att);
    });

    /* --------------------------------------------------
       4) FETCH ALL REQUESTS OVERLAPPING RANGE
       (Leaves, Compoff, Regularization etc)
    -------------------------------------------------- */
    const allRequests = await Request.find({
      start_date: { $lte: queryEndDate },
      end_date: { $gte: queryStartDate },
    }).lean();

    /* --------------------------------------------------
       5) FETCH APPROVED REGULARIZATIONS
    -------------------------------------------------- */
    const approvedRegularizations = await Request.find({
      request_type: "Regularise Attendance",
      completed_or_not: true,
      isApproved: true,
      raised_on: { $lte: queryEndDate },
    }).lean();

    // regularization map: empId_date -> reg data
    const regularizationMap = {};
    approvedRegularizations.forEach((req) => {
      const empId = normalizeId(req.requestor_id);

      req.regulariseData?.forEach((reg) => {
        const regDate = normalizeDate(reg.date);
        const key = `${empId}_${regDate}`;

        regularizationMap[key] = {
          punch_in_time: reg.punch_in_time,
          punch_out_time: reg.punch_out_time,
          working_hours: reg.working_hours,
          reason: reg.reason,
        };
      });
    });

    /* --------------------------------------------------
       6) BUILD REQUEST DATE MAP
       empId_date -> request info
    -------------------------------------------------- */
    const requestDateMap = {};

    const safePush = (obj, key, value) => {
      if (!obj[key]) obj[key] = [];
      obj[key].push(value);
    };

    allRequests.forEach((req) => {
      const empId = normalizeId(req.requestor_id);

      // ✅ Regularization handled separately already
      if (req.request_type === "Regularise Attendance") return;

      // ✅ If leave request has claimed_leave_dates
      if (
        Array.isArray(req.claimed_leave_dates) &&
        req.claimed_leave_dates.length
      ) {
        req.claimed_leave_dates.forEach((d) => {
          const dayKey = normalizeDate(d.date);
          const key = `${empId}_${dayKey}`;
          safePush(requestDateMap, key, {
            request_type: req.request_type,
            leave_type: req.leave_type,
            days_claimed: d.days_claimed,
            reason: req.reason,
            status: req.isApproved ? "Approved" : "Pending",
          });
        });
        return;
      }

      // ✅ If compOff has compOffData
      if (Array.isArray(req.compOffData) && req.compOffData.length) {
        req.compOffData.forEach((c) => {
          const dayKey = normalizeDate(c.date);
          const key = `${empId}_${dayKey}`;
          safePush(requestDateMap, key, {
            request_type: req.request_type,
            leave_type: req.leave_type,
            dayValue: c.dayValue,
            workingHours: c.workingHours,
            status: req.isApproved ? "Approved" : "Pending",
          });
        });
        return;
      }

      // ✅ Generic leave request (date range)
      if (req.start_date && req.end_date) {
        const start = new Date(req.start_date);
        const end = new Date(req.end_date);
        const dates = getDateRange(start, end);

        dates.forEach((dt) => {
          const dayKey = normalizeDate(dt);
          const key = `${empId}_${dayKey}`;
          safePush(requestDateMap, key, {
            request_type: req.request_type,
            leave_type: req.leave_type,
            reason: req.reason,
            status: req.isApproved ? "Approved" : "Pending",
          });
        });
      }
    });
    /* --------------------------------------------------
   7) MAIN OUTPUT: EMPLOYEE-WISE
-------------------------------------------------- */
    const dateList = getDateRange(queryStartDate, queryEndDate);

    const users = [];

    for (const emp of employees) {
      const empId = normalizeId(emp.employee_id);

      const userObj = {
        employee_Id: empId,
        employee_Name: emp.employee_details?.name || "N/A",
        designation: emp.official_details?.designation || "N/A",

        weekly_off_rule_id: emp.weekly_off_rule_id || null,
        weekly_off_rule_name: emp.weekly_off_rule_name || null,

        // ✅ all days of range in single object
        days: {}, // "YYYY-MM-DD": {...}
      };

      for (const dateObj of dateList) {
        const dateKey = normalizeDate(dateObj);
        const mapKey = `${empId}_${dateKey}`;

        const att = attendanceMap.get(mapKey);
        const regData = regularizationMap[mapKey];
        const requests = requestDateMap[mapKey] || [];

        const weekOffDetails = getWeekOffDetails(emp, dateObj);

        let finalStatus = att?.status || "Absent";
        let punchIn = att?.punch_in_time || null;
        let punchOut = att?.punch_out_time || null;
        let workingHours = att?.working_hours || 0;

        // ✅ Apply approved regularization if absent / invalid
        const isAbsentOrInvalid =
          finalStatus === "Absent" ||
          (!att?.punch_in_time && !att?.punch_out_time);

        if (isAbsentOrInvalid && regData) {
          finalStatus = "Present";
          punchIn = regData.punch_in_time;
          punchOut = regData.punch_out_time;
          workingHours = regData.working_hours;
        }

        // ✅ If no attendance but it's week off
        if (!att && weekOffDetails.isWeekOff) {
          finalStatus = "Week-Off";
        }

        // ✅ Leave override
        const hasApprovedLeave = requests.some((r) => r.status === "Approved");
        if (hasApprovedLeave) {
          finalStatus = "Leave";
        }

        // ✅ store day info
        userObj.days[dateKey] = {
          date: dateObj, // optional, can remove to reduce payload
          status: finalStatus,

          punch_in_time: punchIn,
          punch_out_time: punchOut,
          working_hours: workingHours,

          // ✅ week off info
          isWeekOff: weekOffDetails.isWeekOff,
          weekOffType: weekOffDetails.weekOffType || null,

          // ✅ requests for that date
          requests,

          // flags
          isRegularized: Boolean(regData),
        };
      }

      users.push(userObj);
    }
    /* --------------------------------------------------
       8) RESPONSE
    -------------------------------------------------- */
    return res.status(200).json({
      message: "Attendance data fetched successfully",
      success: true,
      data: {
        startDate,
        endDate,
        users,
      },
      pagination: {
        totalUsers,
        totalPages,
        currentPage,
        limit: LIMIT,
      },
    });
  } catch (error) {
    console.error("Error fetching attendance:", error);
    return res.status(500).json({
      message: "Server error.",
      error: error.message,
      success: false,
    });
  }
};

module.exports.updateAttendanceStatus = async (req, res) => {
  try {
    const changes = req.body; // Expect an array of change objects

    // 1. Basic Validation for the incoming array
    if (!Array.isArray(changes) || changes.length === 0) {
      return res.status(400).json({
        message:
          "Request body must be a non-empty array of attendance updates.",
        success: false,
      });
    }

    const allowedStatuses = ["Present", "Absent", "P", "A"];
    const results = [];
    const errors = [];

    // Use Promise.all to process all updates concurrently
    await Promise.all(
      changes.map(async (change) => {
        const { employeeId, date, companyCode, status } = change; // Destructure each individual change object

        // Validate each change object
        if (!employeeId || !date || !companyCode || !status) {
          errors.push({
            employeeId,
            date,
            message:
              "Employee ID, Date, Company Code, and Status are required for each entry.",
          });
          return; // Skip to the next change
        }

        const queryDate = new Date(`${date}T00:00:00.000Z`); // Date in YYYY-MM-DD
        if (isNaN(queryDate.getTime())) {
          errors.push({
            employeeId,
            date,
            message:
              "Invalid date format for update. Use YYYY-MM-DD for each entry.",
          });
          return;
        }

        // 2. Validate the new status
        if (!allowedStatuses.includes(status)) {
          // Use 'status' directly from the change object
          errors.push({
            employeeId,
            date,
            message: `Invalid status '${status}' provided. Only 'Present' or 'Absent' allowed.`,
          });
          return;
        }

        // Map frontend 'P'/'A' to backend 'Present'/'Absent'
        const statusForDb = status.toUpperCase() === "P" ? "Present" : "Absent";

        // 3. Prepare Update Fields
        let updateFields = { status: statusForDb };

        // if (statusForDb === "Absent") {
        //   updateFields.punch_in_time = null;
        //   updateFields.punch_out_time = null;
        //   updateFields.working_hours = 0;
        // }
        // No 'else if (statusForDb === "Present")' needed here unless you want to set defaults
        // when changing *to* present, as discussed in your original code comments.

        // 4. Find and Update the Attendance Record
        try {
          const updatedAttendance = await Attendance.findOneAndUpdate(
            {
              employee_Id: employeeId,
              date: queryDate,
              company_code: Number(companyCode),
            },
            { $set: updateFields },
            { new: true, runValidators: true }, // `new: true` returns the updated document
          );

          if (!updatedAttendance) {
            errors.push({
              employeeId,
              date,
              message: "Attendance record not found for the given criteria.",
            });
          } else {
            results.push({
              employeeId,
              date,
              status: statusForDb,
              message: `Updated to ${statusForDb}`,
              data: updatedAttendance,
            });
          }
        } catch (dbError) {
          console.error(
            `Database error for ${employeeId} on ${date}:`,
            dbError,
          );
          errors.push({
            employeeId,
            date,
            message: `Database error: ${dbError.message}`,
          });
        }
      }),
    );

    // 5. Send Consolidated Response
    if (errors.length > 0) {
      // If there are any errors, send a 207 Multi-Status or 400 with details
      return res.status(207).json({
        // 207 Multi-Status is appropriate for partial success/failure
        message: "Some attendance updates failed or had issues.",
        success: false,
        results: results, // Successfully updated records
        errors: errors, // Records that failed
      });
    } else {
      res.status(200).json({
        message: "All attendance statuses updated successfully.",
        data: results, // All successfully updated records
        success: true,
      });
    }
  } catch (error) {
    console.error("Server error during batch attendance status update:", error);
    res.status(500).json({
      message: "Server error during attendance status update.",
      error: error.message,
      success: false,
    });
  }
};

module.exports.downloadAttendanceExcel = async (req, res) => {
  try {
    const { startDate, endDate, companyCode } = req.query;

    if (!startDate || !endDate || !companyCode) {
      return res.status(400).json({
        success: false,
        message: "Start Date, End Date, and Company Code are required",
      });
    }

    const fromDate = new Date(`${startDate}T00:00:00.000Z`);
    const toDate = new Date(`${endDate}T23:59:59.999Z`);

    if (isNaN(fromDate) || isNaN(toDate)) {
      return res.status(400).json({
        success: false,
        message: "Invalid date format",
      });
    }

    /* =====================================================
       1. COMPANY & EMPLOYEES
    ===================================================== */
    const company = await Company.findOne({
      company_code: Number(companyCode),
    });

    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found" });
    }

    const employees = await Employee.find({
      company_id: company._id,
    })
      .select(
        "employee_id employee_details official_details weekly_off weekly_off_rule_id weekly_off_rule_name",
      )
      .lean();

    /* =====================================================
       2. HELPERS
    ===================================================== */
    const normalizeId = (id) =>
      String(id || "")
        .trim()
        .toUpperCase();
    const normalizeDate = (d) => new Date(d).toISOString().split("T")[0];

    const getDateRange = (start, end) => {
      const dates = [];
      const cur = new Date(start);
      while (cur <= end) {
        dates.push(new Date(cur));
        cur.setDate(cur.getDate() + 1);
      }
      return dates;
    };

    const getWeekOfMonth = (date) => {
      const first = new Date(date.getFullYear(), date.getMonth(), 1);
      return Math.ceil((date.getDate() + first.getDay()) / 7);
    };

    const getDayName = (date) =>
      date.toLocaleDateString("en-US", { weekday: "long" });

    const getWeekOffDetails = (emp, date) => {
      const weeklyOff = Array.isArray(emp.weekly_off) ? emp.weekly_off : [];
      const day = getDayName(date);
      const week = getWeekOfMonth(date);

      return weeklyOff.find(
        (r) =>
          r.day_off === day &&
          (!r.weekNumbers?.length || r.weekNumbers.includes(week)),
      );
    };

    // ⭐ FIX: Return "-/-" for empty/null times
    const formatTime = (t) => {
      if (!t) return "--";
      const d = new Date(t);
      if (isNaN(d.getTime())) return "--";
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    };

    // ⭐ FIX: Return "-/-" for empty duration
    const getDuration = (inT, outT) => {
      if (!inT || !outT) return "--";
      const diff = new Date(outT) - new Date(inT);
      if (diff <= 0) return "--";
      const mins = Math.floor(diff / 60000);
      return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, "0")}`;
    };

    const getLeaveShortCode = (req) => {
      const type =
        req.request_type === "CompOff"
          ? "CompOff"
          : req.leave_type || req.request_type || "";
      const upper = type.toUpperCase();

      if (upper === "COMPOFF" || upper === "COMP OFF") return "CO";
      if (upper.includes("CASUAL")) return "CL";
      if (upper.includes("SICK")) return "SL";
      if (upper.includes("PRIVILEGE")) return "PL";
      if (upper.includes("EARNED")) return "EL";

      return upper.substring(0, 2);
    };

    /* =====================================================
       3. FETCH DATA
    ===================================================== */
    const attendance = await Attendance.find({
      date: { $gte: fromDate, $lte: toDate },
    }).lean();

    const attendanceMap = new Map();
    attendance.forEach((a) => {
      attendanceMap.set(
        `${normalizeId(a.employee_Id)}_${normalizeDate(a.date)}`,
        a,
      );
    });

    const requests = await Request.find({
      start_date: { $lte: toDate },
      end_date: { $gte: fromDate },
    }).lean();

    const approvedRegularizations = await Request.find({
      request_type: "Regularise Attendance",
      completed_or_not: true,
      isApproved: true,
    }).lean();

    /* =====================================================
       4. MAP REGULARIZATION & REQUESTS
    ===================================================== */
    const regularizationMap = {};
    approvedRegularizations.forEach((r) => {
      const empId = normalizeId(r.requestor_id);
      r.regulariseData?.forEach((d) => {
        regularizationMap[`${empId}_${normalizeDate(d.date)}`] = d;
      });
    });

    const requestDateMap = {};
    const pushReq = (key, val) => {
      if (!requestDateMap[key]) requestDateMap[key] = [];
      requestDateMap[key].push(val);
    };

    requests.forEach((r) => {
      if (r.request_type === "Regularise Attendance") return;

      const empId = normalizeId(r.requestor_id);

      if (
        Array.isArray(r.claimed_leave_dates) &&
        r.claimed_leave_dates.length > 0
      ) {
        r.claimed_leave_dates.forEach((d) =>
          pushReq(`${empId}_${normalizeDate(d.date)}`, r),
        );
        return;
      }

      if (r.start_date && r.end_date) {
        getDateRange(new Date(r.start_date), new Date(r.end_date)).forEach(
          (dt) => pushReq(`${empId}_${normalizeDate(dt)}`, r),
        );
      }
    });

    /* =====================================================
       5. EXCEL SETUP
    ===================================================== */
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Attendance Report");

    sheet.mergeCells("A1:E1");
    sheet.getCell("A1").value = `Attendance Report (${company.company_name})`;
    sheet.getCell("A1").font = { bold: true, size: 14 };
    sheet.getCell("A1").alignment = { horizontal: "center" };

    sheet.getRow(2).values = [
      "Emp Code",
      "Employee Name",
      "Designation",
      "Presents",
      "Absents",
    ];

    const allDates = getDateRange(fromDate, toDate);
    let col = 6;

    allDates.forEach((d) => {
      sheet.mergeCells(2, col, 2, col + 3);
      const headerCell = sheet.getCell(2, col);
      headerCell.value = `${d.toLocaleDateString("en-GB")} (${d.toLocaleDateString("en-US", { weekday: "short" })})`;
      headerCell.font = { bold: true };
      headerCell.alignment = { horizontal: "center" };
      headerCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFD9D9D9" },
      };
      headerCell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };

      ["Status", "In", "Out", "Hrs"].forEach((h, i) => {
        const subCell = sheet.getRow(3).getCell(col + i);
        subCell.value = h;
        subCell.alignment = { horizontal: "center" };
        subCell.font = { bold: true };
        subCell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFE6E6E6" },
        };
        subCell.border = {
          top: { style: "thin" },
          left: { style: "thin" },
          bottom: { style: "thin" },
          right: { style: "thin" },
        };
      });
      col += 4;
    });

    /* =====================================================
       6. DATA ROWS
    ===================================================== */
    for (const emp of employees) {
      const empId = normalizeId(emp.employee_id);
      let presents = 0;
      let absents = 0;

      const row = [
        emp.employee_id,
        emp.employee_details?.name || "N/A",
        emp.official_details?.designation || "N/A",
        0,
        0,
      ];

      const statusColors = [];

      for (const d of allDates) {
        const key = `${empId}_${normalizeDate(d)}`;
        const att = attendanceMap.get(key);
        const reg = regularizationMap[key];
        const reqs = requestDateMap[key] || [];
        const weekOff = getWeekOffDetails(emp, d);

        let status = "A";
        let inT = att?.punch_in_time;
        let outT = att?.punch_out_time;
        let color = "RED";

        const approvedReq = reqs.find(
          (r) => r.isApproved === true || r.status === "Approved",
        );
        const pendingReq = reqs.find(
          (r) => !r.isApproved && r.status !== "Rejected",
        );

        // --- LOGIC ---
        if (approvedReq) {
          status = getLeaveShortCode(approvedReq);
          color = "GREEN";
        } else if (pendingReq) {
          status = getLeaveShortCode(pendingReq);
          color = "RED";
        } else if ((!att?.punch_in_time || !att?.punch_out_time) && reg) {
          status = "P";
          inT = reg.punch_in_time;
          outT = reg.punch_out_time;
          presents++;
          color = "GREEN";
        } else if (!att && weekOff) {
          status = "W/O";
          presents++; // Adjust based on paid leave policy
          color = "GREEN";
        } else if (att) {
          const hasIn = !!att.punch_in_time;
          const hasOut = !!att.punch_out_time;
          const attStatus = (att.status || "").toUpperCase();

          if (attStatus === "PRESENT" || (hasIn && hasOut)) {
            status = "P";
            presents++;
            color = "GREEN";
          } else if (attStatus.includes("HALF")) {
            status = "H/D";
            presents += 0.5;
            absents += 0.5;
            color = "RED";
          } else if (hasIn || hasOut) {
            status = "MP";
            color = "ORANGE";
            absents++;
          } else {
            absents++;
            color = "RED";
          }
        } else {
          absents++;
          color = "RED";
        }

        row.push(
          status,
          formatTime(inT),
          formatTime(outT),
          getDuration(inT, outT),
        );
        statusColors.push(color);
      }

      row[3] = presents;
      row[4] = absents;

      const excelRow = sheet.addRow(row);

      // --- STYLING ---
      excelRow.eachCell((cell, c) => {
        cell.alignment = { horizontal: "center" };
        cell.border = {
          top: { style: "thin" },
          left: { style: "thin" },
          bottom: { style: "thin" },
          right: { style: "thin" },
        };

        if (c >= 6 && (c - 6) % 4 === 0) {
          const colorCode = statusColors[Math.floor((c - 6) / 4)];
          let argb = "FFFF0000";
          if (colorCode === "GREEN") argb = "FF008000";
          if (colorCode === "ORANGE") argb = "FFFFA500";

          cell.font = { color: { argb }, bold: true };
        }
      });
    }

    sheet.columns.forEach((c, i) => (c.width = i === 1 ? 25 : 14));

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=Attendance_Report_${startDate}_to_${endDate}.xlsx`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Error generating Excel" });
  }
};
// module.exports.getAttendanceCountsUserwise = async (req, res) => {
//   try {
//     const {
//       startDate,
//       endDate,
//       companyCode,
//       page = 1,
//       search = "",
//     } = req.query;

//     const LIMIT = 20;
//     const parsedPage = Number(page);
//     const currentPage =
//       Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
//     /* --------------------------------------------------
//        1) VALIDATION
//     -------------------------------------------------- */
//     if (!startDate || !endDate || !companyCode) {
//       return res.status(400).json({
//         success: false,
//         message: "Start Date, End Date, and Company Code are required",
//       });
//     }

//     const queryStartDate = moment.utc(startDate).startOf("day").toDate();
//     const queryEndDate = moment.utc(endDate).endOf("day").toDate();

//     if (isNaN(queryStartDate) || isNaN(queryEndDate)) {
//       return res.status(400).json({
//         success: false,
//         message: "Invalid date format (YYYY-MM-DD)",
//       });
//     }

//     /* --------------------------------------------------
//        2) COMPANY
//     -------------------------------------------------- */
//     const company = await Company.findOne({
//       company_code: Number(companyCode),
//     });

//     if (!company) {
//       return res.status(404).json({
//         success: false,
//         message: "Company not found",
//       });
//     }

//     const CompanyId = new mongoose.Types.ObjectId(company._id);

//     /* --------------------------------------------------
//        HELPERS
//     -------------------------------------------------- */
//     const normalizeId = (id) =>
//       String(id || "")
//         .trim()
//         .toUpperCase();

//     const normalizeDate = (d) => moment.utc(d).format("YYYY-MM-DD");

//     const getDateRange = (start, end) => {
//       const dates = [];
//       let cur = moment.utc(start).startOf("day");
//       const last = moment.utc(end).startOf("day");

//       while (cur.isSameOrBefore(last)) {
//         dates.push(cur.clone().toDate());
//         cur.add(1, "days");
//       }
//       return dates;
//     };

//     const getWeekOfMonth = (date) => {
//       const firstDay = moment.utc(date).startOf("month");
//       const offset = firstDay.day();
//       return Math.ceil((moment.utc(date).date() + offset) / 7);
//     };

//     const getDayName = (date) => moment.utc(date).locale("en").format("dddd");

//     const getWeekOffDetails = (employee, dateObj) => {
//       const weeklyOff = Array.isArray(employee.weekly_off)
//         ? employee.weekly_off
//         : [];

//       const dayName = getDayName(dateObj);
//       const weekNumber = getWeekOfMonth(dateObj);

//       const found = weeklyOff.find((rule) => {
//         const weeks = Array.isArray(rule.weekNumbers) ? rule.weekNumbers : [];
//         return (
//           rule.day_off === dayName &&
//           (weeks.length === 0 || weeks.includes(weekNumber))
//         );
//       });

//       if (!found) return { isWeekOff: false };
//       return { isWeekOff: true };
//     };

//     /* --------------------------------------------------
//        3) FETCH EMPLOYEES (WITH SEARCH)
//     -------------------------------------------------- */
//     const searchQuery = search
//       ? {
//           $or: [
//             { employee_id: { $regex: search, $options: "i" } },
//             { "employee_details.name": { $regex: search, $options: "i" } },
//           ],
//         }
//       : {};

//     const allEmployees = await Employee.find({
//       company_id: CompanyId,
//       ...searchQuery,
//     })
//       .select("employee_id employee_details official_details weekly_off")
//       .lean();

//     const totalUsers = allEmployees.length;
//     const totalPages = Math.ceil(totalUsers / LIMIT);

//     const employees = allEmployees.slice(
//       (currentPage - 1) * LIMIT,
//       currentPage * LIMIT,
//     );
//     if (!employees.length) {
//       return res.status(200).json({
//         success: true,
//         message: "No users found",
//         data: [],
//         pagination: {
//           totalUsers,
//           totalPages,
//           currentPage,
//           limit: LIMIT,
//         },
//       });
//     }

//     /* --------------------------------------------------
//        4) FETCH ATTENDANCE
//     -------------------------------------------------- */
//     const attendanceData = await Attendance.find({
//       // company_code: Number(companyCode),
//       date: { $gte: queryStartDate, $lte: queryEndDate },
//     }).lean();

//     const attendanceMap = new Map();
//     attendanceData.forEach((att) => {
//       attendanceMap.set(
//         `${normalizeId(att.employee_Id)}_${normalizeDate(att.date)}`,
//         att,
//       );
//     });

//     /* --------------------------------------------------
//        5) FETCH REQUESTS
//     -------------------------------------------------- */
//     const allRequests = await Request.find({
//       start_date: { $lte: queryEndDate },
//       end_date: { $gte: queryStartDate },
//     }).lean();

//     const approvedRegularizations = await Request.find({
//       request_type: "Regularise Attendance",
//       completed_or_not: true,
//       isApproved: true,
//     }).lean();

//     const regularizationMap = {};
//     approvedRegularizations.forEach((req) => {
//       const empId = normalizeId(req.requestor_id);
//       req.regulariseData?.forEach((r) => {
//         regularizationMap[`${empId}_${normalizeDate(r.date)}`] = true;
//       });
//     });

//     const requestDateMap = {};
//     const pushReq = (key, val) => {
//       if (!requestDateMap[key]) requestDateMap[key] = [];
//       requestDateMap[key].push(val);
//     };

//     allRequests.forEach((req) => {
//       if (req.request_type === "Regularise Attendance") return;

//       const empId = normalizeId(req.requestor_id);
//       const status = req.isApproved ? "Approved" : "Pending";

//       if (Array.isArray(req.claimed_leave_dates)) {
//         req.claimed_leave_dates.forEach((d) =>
//           pushReq(`${empId}_${normalizeDate(d.date)}`, {
//             request_type: req.request_type,
//             leave_type: req.leave_type,
//             dayValue: Number(d.days_claimed || 1),
//             status,
//           }),
//         );
//         return;
//       }

//       if (req.start_date && req.end_date) {
//         getDateRange(req.start_date, req.end_date).forEach((dt) =>
//           pushReq(`${empId}_${normalizeDate(dt)}`, {
//             request_type: req.request_type,
//             leave_type: req.leave_type,
//             dayValue: Number(req.number_of_days || 1),
//             status,
//           }),
//         );
//       }
//     });

//     /* --------------------------------------------------
//        6) CALCULATE COUNTS (UNCHANGED LOGIC)
//     -------------------------------------------------- */
//     const dateList = getDateRange(queryStartDate, queryEndDate);
//     const result = [];

//     for (const emp of employees) {
//       const empId = normalizeId(emp.employee_id);

//       let presents = 0;
//       let lops = 0;
//       let weekOffs = 0;
//       let missPunch = 0;

//       for (const dateObj of dateList) {
//         const key = `${empId}_${normalizeDate(dateObj)}`;
//         const att = attendanceMap.get(key);
//         const reqs = requestDateMap[key] || [];
//         const isReg = Boolean(regularizationMap[key]);
//         const weekOff = getWeekOffDetails(emp, dateObj);

//         if (weekOff.isWeekOff && !att) {
//           weekOffs += 1;
//           continue;
//         }

//         let status = att?.status || "Absent";

//         if (
//           (status === "Absent" ||
//             (!att?.punch_in_time && !att?.punch_out_time)) &&
//           isReg
//         ) {
//           status = "Present";
//         }

//         const approvedReq = reqs.find((r) => r.status === "Approved");
//         if (approvedReq) {
//           approvedReq.dayValue === 1
//             ? presents++
//             : ((presents += 0.5), (lops += 0.5));
//           continue;
//         }

//         if (status === "Present") presents++;
//         else if (status === "Half Day") {
//           presents += 0.5;
//           lops += 0.5;
//         } else if (String(status).toLowerCase().includes("miss")) {
//           missPunch++;
//         } else {
//           lops++;
//         }
//       }
//       const totalDays = presents + weekOffs + lops + missPunch;
//       result.push({
//         employee_Id: empId,
//         employee_Name: emp.employee_details?.name || "N/A",
//         designation: emp.official_details?.designation || "N/A",
//         totalPresents: presents,
//         weekOffs,
//         missPunch,
//         LOP: lops,
//         payableDays: presents + weekOffs,
//         totalDays,
//       });
//     }

//     return res.status(200).json({
//       success: true,
//       message: "Attendance counts fetched successfully",
//       data: result,
//       pagination: {
//         totalUsers,
//         totalPages,
//         currentPage,
//         limit: LIMIT,
//       },
//     });
//   } catch (error) {
//     console.error("Attendance Count Error:", error);
//     return res.status(500).json({
//       success: false,
//       message: "Internal server error",
//     });
//   }
// };

module.exports.getAttendanceCountsUserwise = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      companyCode,
      page = 1,
      search = "",
    } = req.query;

    const LIMIT = 20;
    const parsedPage = Number(page);
    const currentPage =
      Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

    /* --------------------------------------------------
       1) VALIDATION
    -------------------------------------------------- */
    if (!startDate || !endDate || !companyCode) {
      return res.status(400).json({
        success: false,
        message: "Start Date, End Date, and Company Code are required",
      });
    }

    const queryStartDate = moment.utc(startDate).startOf("day").toDate();
    const queryEndDate = moment.utc(endDate).endOf("day").toDate();

    if (isNaN(queryStartDate) || isNaN(queryEndDate)) {
      return res.status(400).json({
        success: false,
        message: "Invalid date format (YYYY-MM-DD)",
      });
    }

    /* --------------------------------------------------
       2) COMPANY
    -------------------------------------------------- */
    const company = await Company.findOne({
      company_code: Number(companyCode),
    });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const CompanyId = new mongoose.Types.ObjectId(company._id);

    /* --------------------------------------------------
       HELPERS
    -------------------------------------------------- */
    const normalizeId = (id) =>
      String(id || "")
        .trim()
        .toUpperCase();

    const normalizeDate = (d) => moment.utc(d).format("YYYY-MM-DD");

    const getDateRange = (start, end) => {
      const dates = [];
      let cur = moment.utc(start).startOf("day");
      const last = moment.utc(end).startOf("day");

      while (cur.isSameOrBefore(last)) {
        dates.push(cur.clone().toDate());
        cur.add(1, "days");
      }
      return dates;
    };

    const getWeekOfMonth = (date) => {
      const firstDay = moment.utc(date).startOf("month");
      const offset = firstDay.day();
      return Math.ceil((moment.utc(date).date() + offset) / 7);
    };

    const getDayName = (date) => moment.utc(date).locale("en").format("dddd");

    const getWeekOffDetails = (employee, dateObj) => {
      const weeklyOff = Array.isArray(employee.weekly_off)
        ? employee.weekly_off
        : [];

      const dayName = getDayName(dateObj);
      const weekNumber = getWeekOfMonth(dateObj);

      const found = weeklyOff.find((rule) => {
        const weeks = Array.isArray(rule.weekNumbers) ? rule.weekNumbers : [];
        return (
          rule.day_off === dayName &&
          (weeks.length === 0 || weeks.includes(weekNumber))
        );
      });

      if (!found) return { isWeekOff: false };
      return { isWeekOff: true };
    };

    /* --------------------------------------------------
       3) FETCH EMPLOYEES (WITH SEARCH)
    -------------------------------------------------- */
    const searchQuery = search
      ? {
          $or: [
            { employee_id: { $regex: search, $options: "i" } },
            { "employee_details.name": { $regex: search, $options: "i" } },
          ],
        }
      : {};

    const allEmployees = await Employee.find({
      company_id: CompanyId,
      ...searchQuery,
    })
      .select("employee_id employee_details official_details weekly_off")
      .lean();

    const totalUsers = allEmployees.length;
    const totalPages = Math.ceil(totalUsers / LIMIT);

    const employees = allEmployees.slice(
      (currentPage - 1) * LIMIT,
      currentPage * LIMIT,
    );
    if (!employees.length) {
      return res.status(200).json({
        success: true,
        message: "No users found",
        data: [],
        pagination: {
          totalUsers,
          totalPages,
          currentPage,
          limit: LIMIT,
        },
      });
    }

    /* --------------------------------------------------
       4) FETCH ATTENDANCE
    -------------------------------------------------- */
    const attendanceData = await Attendance.find({
      date: { $gte: queryStartDate, $lte: queryEndDate },
    }).lean();

    const attendanceMap = new Map();
    attendanceData.forEach((att) => {
      attendanceMap.set(
        `${normalizeId(att.employee_Id)}_${normalizeDate(att.date)}`,
        att,
      );
    });

    /* --------------------------------------------------
       5) FETCH REQUESTS (FIXED DAY VALUE LOGIC)
    -------------------------------------------------- */
    const allRequests = await Request.find({
      start_date: { $lte: queryEndDate },
      end_date: { $gte: queryStartDate },
    }).lean();

    const approvedRegularizations = await Request.find({
      request_type: "Regularise Attendance",
      completed_or_not: true,
      isApproved: true,
    }).lean();

    const regularizationMap = {};
    approvedRegularizations.forEach((req) => {
      const empId = normalizeId(req.requestor_id);
      req.regulariseData?.forEach((r) => {
        regularizationMap[`${empId}_${normalizeDate(r.date)}`] = true;
      });
    });

    const requestDateMap = {};
    const pushReq = (key, val) => {
      if (!requestDateMap[key]) requestDateMap[key] = [];
      requestDateMap[key].push(val);
    };

    allRequests.forEach((req) => {
      if (req.request_type === "Regularise Attendance") return;

      const empId = normalizeId(req.requestor_id);
      const status = req.isApproved ? "Approved" : "Pending";

      // Case 1: They claimed specific dates
      if (
        Array.isArray(req.claimed_leave_dates) &&
        req.claimed_leave_dates.length > 0
      ) {
        req.claimed_leave_dates.forEach((d) => {
          const val = Number(d.days_claimed);
          pushReq(`${empId}_${normalizeDate(d.date)}`, {
            request_type: req.request_type,
            leave_type: req.leave_type,
            dayValue: val === 0.5 ? 0.5 : 1, // ⭐ FIXED: Ensures it maps to exactly 0.5 or 1
            status,
          });
        });
        return;
      }

      // Case 2: They claimed a date range
      if (req.start_date && req.end_date) {
        // ⭐ FIXED: Check if the whole request is just a 0.5 day leave. Otherwise, each day is worth 1.
        const isHalfDayLeave = Number(req.number_of_days) === 0.5;
        const dailyVal = isHalfDayLeave ? 0.5 : 1;

        getDateRange(req.start_date, req.end_date).forEach((dt) =>
          pushReq(`${empId}_${normalizeDate(dt)}`, {
            request_type: req.request_type,
            leave_type: req.leave_type,
            dayValue: dailyVal,
            status,
          }),
        );
      }
    });

    /* --------------------------------------------------
       6) CALCULATE COUNTS (FIXED HALF DAY COMBINATION)
    -------------------------------------------------- */
    const dateList = getDateRange(queryStartDate, queryEndDate);
    const result = [];

    for (const emp of employees) {
      const empId = normalizeId(emp.employee_id);

      let presents = 0;
      let lops = 0;
      let weekOffs = 0;
      let missPunch = 0;

      for (const dateObj of dateList) {
        const key = `${empId}_${normalizeDate(dateObj)}`;
        const att = attendanceMap.get(key);
        const reqs = requestDateMap[key] || [];
        const isReg = Boolean(regularizationMap[key]);
        const weekOff = getWeekOffDetails(emp, dateObj);

        if (weekOff.isWeekOff && !att) {
          weekOffs += 1;
          continue;
        }

        let status = att?.status || "Absent";

        if (
          (status === "Absent" ||
            (!att?.punch_in_time && !att?.punch_out_time)) &&
          isReg
        ) {
          status = "Present";
        }

        const approvedReq = reqs.find((r) => r.status === "Approved");

        // ⭐ FIXED: Half Day Leave + Half Day Worked logic
        if (approvedReq) {
          if (approvedReq.dayValue === 1) {
            // Full day leave covers the whole day
            presents += 1;
          } else if (approvedReq.dayValue === 0.5) {
            // It's a Half-Day Leave. Did they work the other half?
            if (status === "Half Day" || status === "Present") {
              presents += 1; // 0.5 Leave + 0.5 Worked = 1 Full Present Day
            } else {
              presents += 0.5; // 0.5 Leave + 0 Worked = 0.5 Present, 0.5 LOP
              lops += 0.5;
            }
          }
          continue; // Move to the next date
        }

        // If no leave was applied, check normal attendance
        if (status === "Present") {
          presents++;
        } else if (status === "Half Day") {
          presents += 0.5;
          lops += 0.5;
        } else if (String(status).toLowerCase().includes("miss")) {
          missPunch++;
        } else {
          lops++;
        }
      }

      const totalDays = presents + weekOffs + lops + missPunch;
      result.push({
        employee_Id: empId,
        employee_Name: emp.employee_details?.name || "N/A",
        designation: emp.official_details?.designation || "N/A",
        totalPresents: presents,
        weekOffs,
        missPunch,
        LOP: lops,
        payableDays: presents + weekOffs,
        totalDays,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Attendance counts fetched successfully",
      data: result,
      pagination: {
        totalUsers,
        totalPages,
        currentPage,
        limit: LIMIT,
      },
    });
  } catch (error) {
    console.error("Attendance Count Error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

module.exports.downloadAttendanceCountsExcel = async (req, res) => {
  try {
    const { startDate, endDate, companyCode, search = "" } = req.query;

    if (!startDate || !endDate || !companyCode) {
      return res.status(400).json({
        success: false,
        message: "startDate, endDate and companyCode are required",
      });
    }

    const fromDate = moment.utc(startDate).startOf("day").toDate();
    const toDate = moment.utc(endDate).endOf("day").toDate();

    /* --------------------------------------------------
       1) COMPANY
    -------------------------------------------------- */
    const company = await Company.findOne({
      company_code: Number(companyCode),
    });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    /* --------------------------------------------------
       2) FREEZE MAP (employee_id => true)
    -------------------------------------------------- */
    const freezedPayroll = await PayrollAttendance.find({
      company_id: company._id,
      isFreeze: true,
    })
      .select("employee_id")
      .lean();

    const freezeMap = {};
    freezedPayroll.forEach((p) => {
      freezeMap[p.employee_id] = true;
    });

    /* --------------------------------------------------
       3) EMPLOYEES (NO PAGINATION)
    -------------------------------------------------- */
    const searchQuery = search
      ? {
          $or: [
            { employee_id: { $regex: search, $options: "i" } },
            { "employee_details.name": { $regex: search, $options: "i" } },
          ],
        }
      : {};

    const employees = await Employee.find({
      company_id: company._id,
      ...searchQuery,
    })
      .select("employee_id employee_details official_details weekly_off")
      .lean();

    /* --------------------------------------------------
       4) ATTENDANCE + REQUESTS
       (same logic as getAttendanceCountsUserwise)
    -------------------------------------------------- */
    const attendance = await Attendance.find({
      // company_code: Number(companyCode),
      date: { $gte: fromDate, $lte: toDate },
    }).lean();

    const attendanceMap = new Map();
    attendance.forEach((a) => {
      attendanceMap.set(
        `${a.employee_Id}_${moment.utc(a.date).format("YYYY-MM-DD")}`,
        a,
      );
    });

    const requests = await Request.find({
      start_date: { $lte: toDate },
      end_date: { $gte: fromDate },
    }).lean();

    const dateList = [];
    let cur = moment.utc(fromDate);
    while (cur.isSameOrBefore(toDate)) {
      dateList.push(cur.clone().toDate());
      cur.add(1, "days");
    }

    /* --------------------------------------------------
       5) CALCULATE COUNTS
    -------------------------------------------------- */
    const rows = [];

    for (const emp of employees) {
      let presents = 0;
      let lops = 0;
      let weekOffs = 0;
      let missPunch = 0;

      for (const d of dateList) {
        const key = `${emp.employee_id}_${moment.utc(d).format("YYYY-MM-DD")}`;
        const att = attendanceMap.get(key);

        if (!att) {
          lops++;
          continue;
        }

        const st = String(att.status || "").toLowerCase();

        if (st === "present") presents++;
        else if (st === "half day") {
          presents += 0.5;
          lops += 0.5;
        } else if (st.includes("miss")) missPunch++;
        else lops++;
      }

      const totalDays = presents + weekOffs + lops + missPunch;

      rows.push({
        employee_id: emp.employee_id,
        employee_name: emp.employee_details?.name || "N/A",
        presents,
        weekOffs,
        lop: lops,
        missPunch,
        totalDays,
        freeze: Boolean(freezeMap[emp.employee_id]),
      });
    }

    /* --------------------------------------------------
       6) EXCEL GENERATION
    -------------------------------------------------- */
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Attendance Counts");

    sheet.columns = [
      { header: "Employee ID", key: "employee_id", width: 15 },
      { header: "Employee Name", key: "employee_name", width: 25 },
      { header: "Presents", key: "presents", width: 12 },
      { header: "W/O", key: "weekOffs", width: 10 },
      { header: "LOP", key: "lop", width: 10 },
      { header: "MissPunch", key: "missPunch", width: 12 },
      { header: "Total Days", key: "totalDays", width: 12 },
      { header: "Freeze", key: "freeze", width: 10 },
    ];

    sheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true };
      cell.alignment = { horizontal: "center" };
    });

    rows.forEach((r) => sheet.addRow(r));

    sheet.eachRow((row, rowNum) => {
      if (rowNum === 1) return;
      row.eachCell((cell) => {
        cell.alignment = { horizontal: "center" };
      });
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=Attendance_Counts_${startDate}_to_${endDate}.xlsx`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error("Download attendance count excel error:", err);
    res.status(500).json({
      success: false,
      message: "Failed to generate attendance count Excel",
    });
  }
};

module.exports.addEmployeeMapping = async (req, res) => {
  try {
    const { employee_id, name, email, company_code } = req.body;

    // 1. Basic validation
    if (!employee_id || !name || !email || !company_code) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    // 2. Find company by company_code
    const company = await Company.findOne({ company_code });
    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    // 3. Prevent duplicate employee_id or email
    const existing = await EmployeeIdToNameMapping.findOne({
      $or: [{ employee_id }, { email }],
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: "Employee ID or Email already exists",
      });
    }

    // 4. Create mapping
    const mapping = await EmployeeIdToNameMapping.create({
      employee_id,
      name,
      email,
      company: company._id,
      company_code,
    });

    return res.status(201).json({
      success: true,
      message: "Employee mapping created successfully",
      data: mapping,
    });
  } catch (error) {
    console.error("Add Employee Mapping Error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
