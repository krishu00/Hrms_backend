// const GeneralHolidays = require("../models/GeneralHolidays");
// const { HolidayGroup, Holiday } = require("../models/GeneralHolidays");
// const Company = require("../models/CompanyModel");

// // ✅ Add a new holiday
// module.exports.addHoliday = async (req, res) => {
//   try {
//     const {
//       leaveYear,
//       isOptionalHoliday,
//       holiday_date,
//       holiday_name,
//       leaveType,
//     } = req.body;
//     console.log(req.body, "req.body");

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

//     // Check if the employee has 'admin' role
//     if (!employee.job_roles.includes("admin")) {
//       return res.status(403).json({
//         success: false,
//         message: "Access denied. Only admin users can add general holidays.",
//       });
//     }

//     // Check if the company exists

//     if (!company) {
//       return res.status(404).json({
//         success: false,
//         message: "Company not found.",
//       });
//     }

//     // Validate required fields
//     if (
//       !leaveYear ||
//       !leaveYear.startDate ||
//       !leaveYear.endDate ||
//       !holiday_date ||
//       !holiday_name
//     ) {
//       return res.status(400).json({
//         success: false,
//         message:
//           "Missing required fields: leaveYear, holiday_date, holiday_name.",
//       });
//     }

//     // Convert dates to valid Date objects
//     const startDate = new Date(leaveYear.startDate);
//     const endDate = new Date(leaveYear.endDate);
//     const holidayDate = new Date(holiday_date);

//     if (isNaN(startDate) || isNaN(endDate) || isNaN(holidayDate)) {
//       return res.status(400).json({
//         success: false,
//         message: "Invalid date format. Use YYYY-MM-DD format.",
//       });
//     }

//     // Get the day of the week
//     const daysOfWeek = [
//       "Sunday",
//       "Monday",
//       "Tuesday",
//       "Wednesday",
//       "Thursday",
//       "Friday",
//       "Saturday",
//     ];
//     const day = daysOfWeek[holidayDate.getDay()];

//     // Create and save a new holiday entry
//     const newHoliday = new GeneralHolidays({
//       company_code: companyCode,
//       leaveYear: { startDate, endDate },
//       isOptionalHoliday: isOptionalHoliday || false,
//       holiday_date: holidayDate,
//       holiday_name,
//       day,
//       leaveType: leaveType,
//     });

//     await newHoliday.save();

//     res.status(201).json({
//       success: true,
//       message: "Holiday added successfully.",
//       holiday: newHoliday,
//     });
//   } catch (error) {
//     res.status(500).json({
//       success: false,
//       message: "Server error.",
//       error: error.message,
//     });
//   }
// };

// // ✅ Fetch all holidays
// module.exports.getHolidays = async (req, res) => {
//   try {
//     console.log("getHolidays");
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

//     const holidays = await GeneralHolidays.find();
//     res.status(200).json(holidays);
//   } catch (error) {
//     res.status(500).json({ message: error.message });
//   }
// };

// module.exports.removeHoliday = async (req, res) => {
//   try {
//     console.log("called remove");

//     const { id } = req.params;
//     if (!id) {
//       return res.status(400).json({ message: "Holiday ID is required" });
//     }

//     const holiday = await GeneralHolidays.findById(id);

//     if (!holiday) {
//       return res.status(404).json({ message: "Holiday not found" });
//     }
//     console.log("holiday", holiday);

//     // Use findByIdAndDelete instead of findByIdAndRemove
//     await GeneralHolidays.findByIdAndDelete(id);
//     console.log("deleted");
//     res.status(200).json({ message: "Holiday removed successfully" });

//     // res.json({ message: "Holiday removed successfully" });
//   } catch (error) {
//     res.status(500).json({ message: error.message });
//   }
// };

// created new group
const mongoose = require("mongoose");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const HolidayGroup = require("../models/GeneralHolidays"); // Now only HolidayGroup is needed

// // ✅ Create a new holiday group
// module.exports.createHolidayGroup = async (req, res) => {
//   try {
//     const { groupName, description, leaveYear, leaveType } = req.body;
//     const companyCode = req.cookies.companyCode;
//     const employeeId = req.cookies.employee_id;

//     if (!employeeId || !companyCode) {
//       return res
//         .status(400)
//         .json({ success: false, message: "Cookies required." });
//     }

//     const company = await Company.findOne({ company_code: companyCode });
//     const employee = company?.employees.find(
//       (emp) => emp.employee_id === employeeId
//     );

//     if (!company || !employee?.job_roles.includes("admin")) {
//       return res
//         .status(403)
//         .json({ success: false, message: "Admin access required." });
//     }

//     if (
//       !groupName ||
//       !leaveYear ||
//       !leaveYear.startDate ||
//       !leaveYear.endDate ||
//       !leaveType
//     ) {
//       return res.status(400).json({
//         success: false,
//         message: "Missing required fields for group.",
//       });
//     }

//     const newHolidayGroup = new HolidayGroup({
//       company_code: companyCode,
//       groupName,
//       description: description || "",
//       leaveYear: {
//         startDate: new Date(leaveYear.startDate),
//         endDate: new Date(leaveYear.endDate),
//       },
//       leaveType,
//       leaves: [], // Initialize with an empty array of leaves
//     });

//     const savedGroup = await newHolidayGroup.save();

//     res.status(201).json({
//       success: true,
//       message: "Holiday group created.",
//       group: savedGroup,
//     });
//     console.log("Holiday group created:", savedGroup);
//   } catch (error) {
//     console.error("Error creating holiday group:", error);
//     res
//       .status(500)
//       .json({ success: false, message: "Server error.", error: error.message });
//   }
// };

module.exports.createHolidayGroup = async (req, res) => {
  try {
    const { groupName, description, leaveYear, leaveType, leaves } = req.body;
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;

    if (!employeeId || !companyCode) {
      return res.status(400).json({
        success: false,
        message: "Cookies required.",
      });
    }

    // ✅ Check if employee is admin
    const company = await Company.findOne({ company_code: companyCode });
    // const employee = company?.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
    const employee = await Employee.findOne({ employee_id: employeeId });

    if (!company || !employee?.job_roles.includes("admin")) {
      return res.status(403).json({
        success: false,
        message: "Admin access required.",
      });
    }

    // ✅ Validate required fields
    if (
      !groupName ||
      !leaveYear ||
      !leaveYear.startDate ||
      !leaveYear.endDate ||
      !leaveType
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields for group.",
      });
    }

    // ✅ Validate at least one leave
    if (!Array.isArray(leaves) || leaves.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one leave must be added to the group.",
      });
    }

    // ✅ Validate each leave
    for (const leave of leaves) {
      if (!leave.holiday_name || !leave.holiday_date) {
        return res.status(400).json({
          success: false,
          message: "Each leave must have a name and date.",
        });
      }
    }

    // ✅ Create holiday group (🌍 globally, no company_code attached)
    const newHolidayGroup = new HolidayGroup({
      groupName,
      description: description || "",
      leaveYear: {
        startDate: new Date(leaveYear.startDate),
        endDate: new Date(leaveYear.endDate),
      },
      leaveType,
      leaves,
    });

    const savedGroup = await newHolidayGroup.save();

    res.status(201).json({
      success: true,
      message: "Holiday group created successfully.",
      group: savedGroup,
    });

    console.log("Holiday group created:", savedGroup);
  } catch (error) {
    console.error("Error creating holiday group:", error);
    res.status(500).json({
      success: false,
      message: "Server error.",
      error: error.message,
    });
  }
};

// module.exports.createHolidayGroup = async (req, res) => {
//   try {
//     const { groupName, description, leaveYear, leaveType, leaves } = req.body;
//     const companyCode = req.cookies.companyCode;
//     const employeeId = req.cookies.employee_id;

//     if (!employeeId || !companyCode) {
//       return res.status(400).json({
//         success: false,
//         message: "Cookies required.",
//       });
//     }

//     const company = await Company.findOne({ company_code: companyCode });
//     const employee = company?.employees.find(
//       (emp) => emp.employee_id === employeeId
//     );

//     if (!company || !employee?.job_roles.includes("admin")) {
//       return res.status(403).json({
//         success: false,
//         message: "Admin access required.",
//       });
//     }

//     // Validate required fields
//     if (
//       !groupName ||
//       !leaveYear ||
//       !leaveYear.startDate ||
//       !leaveYear.endDate ||
//       !leaveType
//     ) {
//       return res.status(400).json({
//         success: false,
//         message: "Missing required fields for group.",
//       });
//     }

//     // Validate that at least one leave is provided
//     if (!Array.isArray(leaves) || leaves.length === 0) {
//       return res.status(400).json({
//         success: false,
//         message: "At least one leave must be added to the group.",
//       });
//     }

//     // Optional: validate each leave structure
//     for (const leave of leaves) {
//       if (!leave.holiday_name || !leave.holiday_date) {
//         return res.status(400).json({
//           success: false,
//           message: "Each leave must have a name and date.",
//         });
//       }
//     }

//     const newHolidayGroup = new HolidayGroup({
//       company_code: companyCode,
//       groupName,
//       description: description || "",
//       leaveYear: {
//         startDate: new Date(leaveYear.startDate),
//         endDate: new Date(leaveYear.endDate),
//       },
//       leaveType,
//       leaves, // set leaves directly from request
//     });

//     const savedGroup = await newHolidayGroup.save();

//     res.status(201).json({
//       success: true,
//       message: "Holiday group created.",
//       group: savedGroup,
//     });

//     console.log("Holiday group created:", savedGroup);
//   } catch (error) {
//     console.error("Error creating holiday group:", error);
//     res.status(500).json({
//       success: false,
//       message: "Server error.",
//       error: error.message,
//     });
//   }
// };

// // ✅ Get all holiday groups for a company
// module.exports.getHolidayGroups = async (req, res) => {
//   try {
//     const companyCode = req.cookies.companyCode;
//     const employeeId = req.cookies.employee_id;

//     if (!employeeId || !companyCode) {
//       return res
//         .status(400)
//         .json({ success: false, message: "Cookies required." });
//     }

//     const company = await Company.findOne({ company_code: companyCode });
//     const employee = company?.employees.find(
//       (emp) => emp.employee_id === employeeId
//     );

//     if (!company || !employee) {
//       return res
//         .status(404)
//         .json({ success: false, message: "Company or employee not found." });
//     }

//     const holidayGroups = await HolidayGroup.find({
//       company_code: companyCode,
//     });
//     res.status(200).json(holidayGroups);
//   } catch (error) {
//     console.error("Error fetching holiday groups:", error);
//     res
//       .status(500)
//       .json({ success: false, message: "Server error.", error: error.message });
//   }
// };
// ✅ Get all holiday groups (Global)
module.exports.getHolidayGroups = async (req, res) => {
  try {
    const employeeId = req.cookies.employee_id;
    const companyCode = req.cookies.companyCode;

    if (!employeeId && !companyCode) {
      return res.status(400).json({
        success: false,
        message: "Employee and companyCode cookie required.",
      });
    }
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    // Verify employee exists (optional)
    const employee = await Employee.findOne({ employee_id: employeeId });
    console.log("employee-holidaygroups", employee);
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found." });
    }

    // ❌ Removed company_code filter to make it global
    const holidayGroups = await HolidayGroup.find();

    res.status(200).json(holidayGroups);
  } catch (error) {
    console.error("Error fetching holiday groups:", error);
    res.status(500).json({
      success: false,
      message: "Server error.",
      error: error.message,
    });
  }
};

module.exports.deleteHolidayGroup = async (req, res) => {
  try {
    console.log("called deleteHolidayGroup");
    console.log("req.params", req.params);
    console.log("req.body", req.body);

    const { groupId } = req.params;
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;
    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required." });
    }
    const Holiday = await HolidayGroup.findById(groupId);
    if (!Holiday) {
      return res
        .status(404)
        .json({ success: false, message: "Holiday group not found." });
    }

    console.log("Holiday", Holiday);

    await HolidayGroup.findByIdAndDelete(groupId);
    res
      .status(200)
      .json({ success: true, message: "Holiday group deleted successfully." });
  } catch (error) {
    console.error("Error deleting holiday group:", error);
    res
      .status(500)
      .json({ success: false, message: "Server error.", error: error.message });
  }
};
// update edit group
// module.exports.updateHolidayGroup = async (req, res) => {
//   try {
//     const { groupName, description, leaveYear, leaves } = req.body;
//     const { holidayGroupId } = req.params; // Assuming you're passing the group ID in the URL
//     const companyCode = req.cookies.companyCode;
//     const employeeId = req.cookies.employee_id;
//     console.log("updateHolidayGroup", req.body, holidayGroupId);
//     console.log("req.params", req.params);
//     console.log("req.body", req.body);
//     console.log("employeeId", employeeId, "companyCode", companyCode);

//     if (!employeeId || !companyCode) {
//       return res.status(400).json({
//         success: false,
//         message: "Cookies required.",
//       });
//     }
//     console.log(1);

//     const company = await Company.findOne({ company_code: companyCode });
//     const employee = company?.employees.find(
//       (emp) => emp.employee_id === employeeId
//     );

//     if (!company || !employee?.job_roles.includes("admin")) {
//       return res.status(403).json({
//         success: false,
//         message: "Admin access required.",
//       });
//     }
//     console.log(2);

//     const holidayGroup = await HolidayGroup.findById(holidayGroupId);

//     if (!holidayGroup) {
//       return res.status(404).json({
//         success: false,
//         message: "Holiday group not found.",
//       });
//     }
//     console.log("holidayGroup.company_code", typeof holidayGroup.company_code);
//     console.log("companyCode", typeof companyCode);

//     console.log(3);

//     if (holidayGroup.company_code !== Number(companyCode)) {
//       return res.status(403).json({
//         success: false,
//         message: "Unauthorized to update this holiday group.",

//       });
//     }
//     console.log("4 22");

//     // Validate required fields
//     if (
//       !groupName ||
//       !leaveYear ||
//       !leaveYear.startDate ||
//       !leaveYear.endDate
//     ) {
//       return res.status(400).json({
//         success: false,
//         message: "Missing required fields for group.",
//       });
//     }
//     console.log(4);

//     // Validate that at least one leave is provided
//     if (!Array.isArray(leaves) || leaves.length === 0) {
//       return res.status(400).json({
//         success: false,
//         message: "At least one leave must be added to the group.",
//       });
//     }
//     console.log(5);

//     // Optional: validate each leave structure
//     for (const leave of leaves) {
//       if (!leave.holiday_name || !leave.holiday_date) {
//         return res.status(400).json({
//           success: false,
//           message: "Each leave must have a name and date.",
//         });
//       }
//     }

//     holidayGroup.groupName = groupName;
//     holidayGroup.description = description || "";
//     holidayGroup.leaveYear.startDate = new Date(leaveYear.startDate);
//     holidayGroup.leaveYear.endDate = new Date(leaveYear.endDate);
//     holidayGroup.leaves = leaves; // Update the leaves array
//     console.log(6);

//     const updatedGroup = await holidayGroup.save();

//     res.status(200).json({
//       success: true,
//       message: "Holiday group updated.",
//       group: updatedGroup,
//     });

//     console.log("Holiday group updated:", updatedGroup);
//   } catch (error) {
//     console.error("Error updating holiday group:", error);
//     res.status(500).json({
//       success: false,
//       message: "Server error.",
//       error: error.message,
//     });
//   }
// };
module.exports.updateHolidayGroup = async (req, res) => {
  try {
    const { groupName, description, leaveYear, leaves } = req.body;
    const { holidayGroupId } = req.params;
    const employeeId = req.cookies.employee_id;
    const companyCode = req.cookies.companyCode;

    console.log("updateHolidayGroup", req.body, holidayGroupId);

    if (!employeeId || !companyCode) {
      return res.status(400).json({
        success: false,
        message: "Cookies required.",
      });
    }

    // ✅ Verify employee & check admin role
    const company = await Company.findOne({ company_code: companyCode });
    // const employee = company?.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
    const employee = await Employee.findOne({ employee_id: employeeId });


    if (!company || !employee?.job_roles.includes("admin")) {
      return res.status(403).json({
        success: false,
        message: "Admin access required.",
      });
    }

    // ✅ Find the holiday group (globally, not filtered by company_code)
    const holidayGroup = await HolidayGroup.findById(holidayGroupId);

    if (!holidayGroup) {
      return res.status(404).json({
        success: false,
        message: "Holiday group not found.",
      });
    }

    // ❌ Removed company_code check
    // if (holidayGroup.company_code !== Number(companyCode)) { ... }

    // ✅ Validate required fields
    if (
      !groupName ||
      !leaveYear ||
      !leaveYear.startDate ||
      !leaveYear.endDate
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields for group.",
      });
    }

    if (!Array.isArray(leaves) || leaves.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one leave must be added to the group.",
      });
    }

    for (const leave of leaves) {
      if (!leave.holiday_name || !leave.holiday_date) {
        return res.status(400).json({
          success: false,
          message: "Each leave must have a name and date.",
        });
      }
    }

    // ✅ Update fields
    holidayGroup.groupName = groupName;
    holidayGroup.description = description || "";
    holidayGroup.leaveYear.startDate = new Date(leaveYear.startDate);
    holidayGroup.leaveYear.endDate = new Date(leaveYear.endDate);
    holidayGroup.leaves = leaves;

    const updatedGroup = await holidayGroup.save();

    res.status(200).json({
      success: true,
      message: "Holiday group updated successfully.",
      group: updatedGroup,
    });

    console.log("Holiday group updated:", updatedGroup);
  } catch (error) {
    console.error("Error updating holiday group:", error);
    res.status(500).json({
      success: false,
      message: "Server error.",
      error: error.message,
    });
  }
};

// ✅ Get details of a specific holiday group with its leaves
module.exports.getHolidayGroupDetails = async (req, res) => {
  try {
    const { groupId } = req.params;
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;

    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required." });
    }

    const company = await Company.findOne({ company_code: companyCode });
    // const employee = company?.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
    const employee = await Employee.findOne({ employee_id: employeeId });


    if (!company || !employee) {
      return res
        .status(404)
        .json({ success: false, message: "Company or employee not found." });
    }

    const holidayGroup = await HolidayGroup.findById(groupId).where({
      company_code: companyCode,
    });

    if (!holidayGroup) {
      return res.status(404).json({
        success: false,
        message: "Holiday group not found for this company.",
      });
    }

    res.status(200).json(holidayGroup);
  } catch (error) {
    console.error("Error fetching holiday group details:", error);
    res
      .status(500)
      .json({ success: false, message: "Server error.", error: error.message });
  }
};

// ✅ Add a new holiday to a specific holiday group
module.exports.addHolidayToGroup = async (req, res) => {
  try {
    const { holiday_date, holiday_name, isOptionalHoliday } = req.body;
    const { groupId } = req.params;
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;

    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required." });
    }

    const company = await Company.findOne({ company_code: companyCode });
    // const employee = company?.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
    const employee = await Employee.findOne({ employee_id: employeeId });
     console.log("employee-addholiday", employee);

    if (!company || !employee?.job_roles.includes("admin")) {
      return res
        .status(403)
        .json({ success: false, message: "Admin access required." });
    }

    const holidayGroup = await HolidayGroup.findById(groupId);
    if (!holidayGroup || holidayGroup.company_code !== parseInt(companyCode)) {
      return res.status(404).json({
        success: false,
        message: "Holiday group not found or does not belong to this company.",
      });
    }

    if (!holiday_date || !holiday_name) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields for holiday.",
      });
    }

    const holidayDateObj = new Date(holiday_date);
    if (isNaN(holidayDateObj)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid date format." });
    }

    const newHoliday = {
      isOptionalHoliday: isOptionalHoliday || false,
      holiday_date: holidayDateObj,
      holiday_name,
      day: new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(
        holidayDateObj
      ),
    };

    holidayGroup.leaves.push(newHoliday);
    const updatedGroup = await holidayGroup.save();

    res
      .status(200) // Changed from 201 as we are updating an existing resource
      .json({
        success: true,
        message: "Holiday added to group.",
        group: updatedGroup,
        holiday: newHoliday,
      });
  } catch (error) {
    console.error("Error adding holiday to group:", error);
    res
      .status(500)
      .json({ success: false, message: "Server error.", error: error.message });
  }
};

// // ✅ Add a new holiday (now removed as we use addHolidayToGroup)
// module.exports.addHoliday = async (req, res) => { ... };

// ✅ Get all holidays for a company (across all groups)
module.exports.getHolidays = async (req, res) => {
  try {
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;

    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required." });
    }

    const company = await Company.findOne({ company_code: companyCode });
    // const employee = company?.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
     const employee = await Employee.findOne({ employee_id: employeeId });
     console.log("employee-getholiday", employee);

    if (!company || !employee) {
      return res
        .status(404)
        .json({ success: false, message: "Company or employee not found." });
    }

    const holidayGroups = await HolidayGroup.find({
      company_code: companyCode,
    });
    const allHolidays = [];
    holidayGroups.forEach((group) => {
      group.leaves.forEach((leave) => {
        allHolidays.push({
          _id: leave._id, // Access the _id of the embedded document
          holidayGroup: { _id: group._id, groupName: group.groupName },
          company_code: group.company_code,
          isOptionalHoliday: leave.isOptionalHoliday,
          holiday_date: leave.holiday_date,
          holiday_name: leave.holiday_name,
          day: leave.day,
        });
      });
    });

    res.status(200).json(allHolidays);
  } catch (error) {
    console.error("Error fetching holidays:", error);
    res
      .status(500)
      .json({ success: false, message: "Server error.", error: error.message });
  }
};

// ✅ Remove a holiday from a specific holiday group
module.exports.removeHoliday = async (req, res) => {
  try {
    const { groupId, holidayId } = req.params;
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;

    if (!employeeId || !companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Cookies required." });
    }

    const company = await Company.findOne({ company_code: companyCode });
    // const employee = company?.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
     const employee = await Employee.findOne({ employee_id: employeeId });

    if (!company || !employee?.job_roles.includes("admin")) {
      return res
        .status(403)
        .json({ success: false, message: "Admin access required." });
    }

    const holidayGroup = await HolidayGroup.findById(groupId);
    if (!holidayGroup || holidayGroup.company_code !== parseInt(companyCode)) {
      return res.status(404).json({
        success: false,
        message: "Holiday group not found or does not belong to this company.",
      });
    }

    const initialLength = holidayGroup.leaves.length;
    holidayGroup.leaves = holidayGroup.leaves.filter(
      (leave) => leave._id.toString() !== holidayId
    );

    if (holidayGroup.leaves.length === initialLength) {
      return res
        .status(404)
        .json({ success: false, message: "Holiday not found in this group." });
    }

    const updatedGroup = await holidayGroup.save();
    res.status(200).json({
      success: true,
      message: "Holiday removed from group.",
      group: updatedGroup,
    });
  } catch (error) {
    console.error("Error removing holiday:", error);
    res
      .status(500)
      .json({ success: false, message: "Server error.", error: error.message });
  }
};
