const WeeklyHolidays = require("../models/WeeklyHolidays");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");

module.exports.addRule = async (req, res) => {
  try {
    console.log("Creating flexible weekly holiday rule...");

    // New Payload Structure expected:
    // {
    //   "ruleName": "Banking Shift 2026",
    //   "effectiveRules": [
    //      { "day": "Sunday", "weekNumbers": [1,2,3,4,5], "offType": "Full Day" },
    //      { "day": "Saturday", "weekNumbers": [2, 4], "offType": "Full Day" }
    //   ],
    //   "leaveYear": { "startDate": "...", "endDate": "..." }
    // }
    const { ruleName, effectiveRules, leaveYear } = req.body;
    const { companyCode } = req.cookies;

    if (
      !companyCode ||
      !ruleName ||
      !effectiveRules ||
      effectiveRules.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Required: companyCode (cookie), ruleName, and effectiveRules definition.",
      });
    }

    // 1. Check Company Exists
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    // 2. Check for Duplicate Rule Name
    const existingRule = await WeeklyHolidays.findOne({
      companyCode,
      ruleName: ruleName.trim(),
    });

    if (existingRule) {
      return res.status(400).json({
        success: false,
        message: `A rule named '${ruleName}' already exists. Please update it or choose a new name.`,
      });
    }

    // 3. Construct the Document
    const startDate = leaveYear?.startDate
      ? new Date(leaveYear.startDate)
      : undefined;
    const endDate = leaveYear?.endDate
      ? new Date(leaveYear.endDate)
      : undefined;

    const newPolicy = new WeeklyHolidays({
      companyCode,
      ruleName,
      effectiveRules, // Saves the array of Day objects
      validFrom: startDate,
      validTo: endDate,
    });

    await newPolicy.save();

    return res.status(201).json({
      success: true,
      message: "New weekly holiday policy created successfully!",
      data: newPolicy,
    });
  } catch (error) {
    console.error("Error creating holiday rule:", error);
    res.status(500).json({
      success: false,
      message: "Server error.",
      error: error.message,
    });
  }
};
// ✅ Fetch all weekly holiday rules for a company
// module.exports.getRules = async (req, res) => {
//   try {
//     console.log("get Weekly Holidays");
//     // Extract employeeId and companyCode from cookies
//     const employeeId = req.cookies.employee_id;
//     const companyCode = req.cookies.companyCode;

//     if (!employeeId || !companyCode) {
//       return res.status(400).json({
//         success: false,
//         message: "Cookies required: employee_id and companyCode",
//       });
//     }
//     console.log("employeeId", employeeId, "companyCode", companyCode);

//     const company = await Company.findOne({ company_code: companyCode });

//     // Fetch employee details from the database
//     const employee = company.employees.find(
//       (emp) => emp.employee_id === employeeId
//     );

//     if (!employee) {
//       return res.status(404).json({
//         success: false,
//         message: "Employee not found.",
//       });
//     }

//     // Check if the company exists

//     if (!company) {
//       return res.status(404).json({
//         success: false,
//         message: "Company not found.",
//       });
//     }
//     const weeklyHolidays = await WeeklyHolidays.find({
//       companyCode: companyCode,
//     });
//     res.status(200).json(weeklyHolidays);
//   } catch (error) {
//     res.status(500).json({ message: error.message });
//   }
// };
module.exports.getRules = async (req, res) => {
  try {
    console.log("get Weekly Holidays");

    const employeeId = req.cookies.employee_id;
    const companyCode = req.cookies.companyCode;

    if (!employeeId || !companyCode) {
      return res.status(400).json({
        success: false,
        message: "Cookies required: employee_id and companyCode",
      });
    }

    console.log("employeeId", employeeId, "companyCode", companyCode);

    // ✅ Verify company + employee (still needed for access control)
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found.",
      });
    }

    // const employee = company.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
    const employee = await Employee.findOne({ employee_id: employeeId });
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found.",
      });
    }

    // ✅ Fetch weekly holidays globally (🌍 no company filter)
    const weeklyHolidays = await WeeklyHolidays.find();

    res.status(200).json(weeklyHolidays);
  } catch (error) {
    console.error("Error fetching weekly holidays:", error);
    res.status(500).json({ message: error.message });
  }
};

// ✅ Remove a weekly holiday rule
module.exports.removeRule = async (req, res) => {
  try {
    const { id } = req.params;
    console.log("called remove", id);

    const deletedRule = await WeeklyHolidays.findByIdAndDelete(id);
    console.log("deletedRule", deletedRule);

    if (!deletedRule) {
      return res.status(404).json({
        success: false,
        message: "Weekly holiday rule not found.",
      });
    }
    res.status(200).json({ message: "Holiday removed successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
