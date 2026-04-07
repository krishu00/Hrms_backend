const moment = require("moment");
const Request = require("../models/RequestModel");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const Group = require("../models/GroupModel");
const Attendance = require("../models/AttendanceModel");
const Template = require("../models/TemplateModel");
const EmployeeIdToNameMapping = require("../models/EmployeeIdToNameMapping");
const LeaveBalance = require("../models/LeavesBalanceSchema");
const { sendMailToUser } = require("../util/SendMail");
const { encrypt, decrypt } = require("../util/EncryptDecrypt");
const UserToken = require("../models/UserTokenModel");
const sendFCMNotification = require("../util/sendFCMNotification");
const { sendRequestNotification } = require("../util/notificationHelper");
const mongoose = require("mongoose");
const ExcelJS = require("exceljs"); // Assuming you use this
const path = require("path");
const fs = require("fs");

// Remove 'employees' argument as it's not used when querying the database.
const getReportingManagerId = async (employees, reportingManagerName) => {
  if (!reportingManagerName) return null;

  console.log("Searching for reporting manager:", reportingManagerName.trim());

  // Query Employee model by name (case-insensitive and exact match on trimmed name)
  const manager = await Employee.findOne({
    "employee_details.name": {
      $regex: new RegExp(`^${reportingManagerName.trim()}$`, "i"),
    },
  });

  return manager ? manager.employee_id : null;
};
const getDayValue = (dayType) => {
  const t = String(dayType || "")
    .toLowerCase()
    .trim();

  // ✅ full day
  if (t === "full_day") return 1;

  // ✅ half day aliases
  if (t === "half_day") return 0.5;

  // ✅ your frontend sends these
  if (t === "first_session" || t === "second_session") return 0.5;

  return null; // IMPORTANT
};

// module.exports.employeeLeave = async (req, res, next) => {
//   try {
//     const requestor_employee_id = req.cookies.employee_id;
//     const requestor_company_code = req.cookies.companyCode;

//     // Extract all necessary fields
//     const {
//       start_date,
//       end_date,
//       leave_type,
//       number_of_days,
//       reason,
//       start_day_type,
//       end_day_type,
//     } = req.body;

//     console.log("body ", req.body);

//     // --- Initial Validation ---
//     if (
//       !start_date ||
//       !end_date ||
//       !leave_type ||
//       number_of_days == null ||
//       !reason
//     ) {
//       return res.status(400).json({ message: "All fields are required." });
//     }

//     const parsedStartDate = new Date(start_date);
//     const parsedEndDate = new Date(end_date);
//     if (isNaN(parsedStartDate.getTime()) || isNaN(parsedEndDate.getTime())) {
//       return res.status(400).json({ message: "Invalid date format" });
//     }

//     // --- Employee & Manager Fetch (Omitted for brevity, assume correct) ---
//     const company = await Company.findOne({
//       company_code: requestor_company_code,
//     });
//     if (!company) return res.status(404).json({ message: "Company not found" });

//     const employee = await Employee.findOne({
//       employee_id: requestor_employee_id,
//     }).lean();
//     if (!employee)
//       return res.status(404).json({ message: "Employee not found." });

//     const joiningDate = new Date(employee.joining_date);
//     if (parsedStartDate < joiningDate) {
//       return res
//         .status(400)
//         .json({ message: "Leave cannot be applied before your joining date." });
//     }

//     const reportingManagerName =
//       employee.official_details.reporting_manager?.trim();
//     if (!reportingManagerName) {
//       return res
//         .status(404)
//         .json({ message: "Reporting manager not found for this employee." });
//     }

//     const reportingManagerId = await getReportingManagerId(
//       null,
//       reportingManagerName,
//     );
//     // const reportingManagerId = getReportingManagerId(
//     //   Employee,
//     //   reportingManagerName
//     // );

//     if (!reportingManagerId) {
//       return res
//         .status(404)
//         .json({ message: "Reporting manager details (ID) not found." });
//     }

//     const managerEmail = (
//       await Employee.findOne({ employee_id: reportingManagerId })
//         .select("employee_details.email")
//         .lean()
//     )?.employee_details.email;
//     if (!managerEmail) {
//       return res
//         .status(404)
//         .json({ message: "Reporting manager email not found." });
//     }

//     // --- Leave Balance Check/Update ---
//     const leaveTypeLower = leave_type.toLowerCase().trim();
//     console.log("leaveTypeLower", leaveTypeLower);

//     const isCompOff = leaveTypeLower === "compoff";
//     const requestType = isCompOff ? "CompOff" : "Leave"; // CompOff is the claim/consumption request here
//     const balanceKey = isCompOff ? "compoff" : leaveTypeLower;

//     const pendingFieldMap = {
//       "annual leave": "balance_including_pending_leaves_Al",
//       "sick leave": "balance_including_pending_leaves_SL",
//       "maternity leave": "balance_including_pending_leaves_ML",
//       "medical leave": "balance_including_pending_leaves_ML",
//       compoff: "balance_including_pending_leaves_CO",
//     };

//     if (requestType !== "Regularise Attendance") {
//       const leaveBalance = await LeaveBalance.findOne({
//         employeeId: requestor_employee_id,
//         isActive: true,
//       });
//       if (!leaveBalance)
//         return res.status(404).json({ message: "Leave balance not found." });

//       const matchedLeaveType = leaveBalance.leaveDetails.find(
//         (lt) =>
//           lt.leaveTypeId?.toString() === leave_type ||
//           lt.leaveTypeName?.toLowerCase() === balanceKey,
//       );
//       console.log("matchedLeaveType", matchedLeaveType);

//       if (!matchedLeaveType) {
//         return res
//           .status(400)
//           .json({ message: `No leave balance found for: ${leave_type}` });
//       }
//       if (matchedLeaveType.closingBalance < number_of_days) {
//         return res.status(400).json({
//           message: `Insufficient balance. Only ${matchedLeaveType.closingBalance} day(s) left.`,
//         });
//       }

//       const pendingField = pendingFieldMap[balanceKey];
//       console.log("pendingField", pendingField);

//       if (pendingField && leaveBalance[pendingField] !== undefined) {
//         // Deduction Logic (Pending Update)
//         leaveBalance[pendingField] += number_of_days;
//         matchedLeaveType.closingBalance -= number_of_days;
//         await leaveBalance.save();

//         console.log(
//           `✅ ${leave_type} applied — Pending: ${leaveBalance[pendingField]}, Closing: ${matchedLeaveType.closingBalance}`,
//         );
//       } else {
//         console.warn(
//           `⚠️ Unrecognized leave type or field missing: ${leave_type} or pending field ${pendingField}`,
//         );
//       }
//     } else {
//       console.log("Request is Regularise Attendance, skipping balance update.");
//     }

//     // 🚀 CRITICAL FIX: Calculate dayValue for the Mongoose schema validation
//     // const getDayValue = (dayType) =>
//     //   dayType === "full_day" ? 1 : dayType === "half_day" ? 0.5 : 0;

//     // const compOffDataForSchema = [];

//     // if (isCompOff) {
//     //   const dayValue = getDayValue(start_day_type);

//     //   if (![1, 0.5].includes(dayValue)) {
//     //     return res.status(400).json({
//     //       message: `Invalid start_day_type for CompOff. Must be full_day / first_session / second_session`,
//     //     });
//     //   }

//     //   compOffDataForSchema.push({
//     //     date: parsedStartDate,
//     //     dayValue,
//     //     claimed_amount: 0,
//     //   });
//     // }

//     const getDayValue = (dayType) =>
//       dayType === "full_day" ? 1 : dayType === "half_day" ? 0.5 : 0;

//     const compOffDataForSchema = [];

//     if (isCompOff) {
//       const dayValue = getDayValue(start_day_type);

//       // if (!["full_day", "first_session", "second_session"].includes(start_day_type)) {
//       //   return res.status(400).json({
//       //     message: `Invalid start_day_type for CompOff. Must be full_day / first_session / second_session`,
//       //   });
//       // }

//       compOffDataForSchema.push({
//         date: parsedStartDate,
//         // We use number_of_days or dayValue for a single-day request
//         dayValue: number_of_days,
//         claimed_amount: 0, // Claim requests don't start with claimed_amount set.
//       });
//     }

//     // --- Create New Request ---
//     const newRequest = new Request({
//       requestor_id: requestor_employee_id,
//       requestor_name: employee.employee_details.name,
//       requestor_email: employee.employee_details.email,
//       start_date: parsedStartDate,
//       end_date: parsedEndDate,
//       request_type: requestType,
//       leave_type: isCompOff ? undefined : leave_type,
//       number_of_days: number_of_days,
//       reason: reason,

//       // CompOff Specific Data (uses the calculated array)
//       ...(isCompOff && { compOffData: compOffDataForSchema }),

//       list_of_approvers: [
//         {
//           employee_id: reportingManagerId,
//           name: reportingManagerName,
//           //   email_id: company.employees.find(
//           //     (emp) => emp.employee_id === reportingManagerId
//           //   )?.employee_details.email,
//           // },
//           email_id: (
//             await Employee.findOne({ employee_id: reportingManagerId })
//           )?.employee_details.email,
//         },
//       ],
//       reminder_days: 0,
//       current_approver_id: reportingManagerId,
//       completed_or_not: false,
//       current_level: 1,
//     });

//     newRequest.encrypt_id = await encrypt(
//       `${newRequest._id.toString()}_${newRequest.current_level}`,
//     );
//     const result = await newRequest.save(); // This will succeed now

//     const encrypt_id = await encrypt(
//       `${result._id.toString()}_${result.current_level}`,
//     );

//     await sendRequestNotification({
//       requestType: `${requestType} Request`,
//       employee,
//       reportingManagerId,
//       reportingManagerName,
//       company,
//       newRequest: result,
//       encrypt_id,
//       mailSubject: `${requestType} Request`,
//       fcmTitle: `New ${requestType} Request`,
//       fcmBody: `${employee.employee_details.name} applied for New ${requestType} Request`,
//     });

//     res.status(201).json({
//       message: `${requestType} request created successfully`,
//       data: result,
//     });
//   } catch (error) {
//     console.error("❌ Error creating leave request:", error);
//     res.status(500).json({
//       message: "Server error",
//       error: error.message,
//     });
//   }
// };

module.exports.employeeLeave = async (req, res, next) => {
  try {
    const requestor_employee_id = req.cookies.employee_id;
    const requestor_company_code = req.cookies.companyCode;

    const {
      start_date,
      end_date,
      leave_type,
      number_of_days,
      reason,
      start_day_type,
      end_day_type,
    } = req.body;

    // --- 1. Initial Validation ---
    if (!start_date || !end_date || !leave_type || number_of_days == null || !reason) {
      return res.status(400).json({ message: "All fields are required." });
    }

    const parsedStartDate = new Date(start_date);
    const parsedEndDate = new Date(end_date);
    if (isNaN(parsedStartDate.getTime()) || isNaN(parsedEndDate.getTime())) {
      return res.status(400).json({ message: "Invalid date format" });
    }

    // --- 2. Fetch Employee & Manager Details ---
    const company = await Company.findOne({ company_code: requestor_company_code });
    if (!company) return res.status(404).json({ message: "Company not found" });

    const employee = await Employee.findOne({ employee_id: requestor_employee_id }).lean();
    if (!employee) return res.status(404).json({ message: "Employee not found." });

    const joiningDate = new Date(employee.joining_date);
    if (parsedStartDate < joiningDate) {
      return res.status(400).json({ message: "Leave cannot be applied before your joining date." });
    }

    const reportingManagerName = employee.official_details.reporting_manager?.trim();
    if (!reportingManagerName) {
      return res.status(404).json({ message: "Reporting manager not found for this employee." });
    }

    const reportingManagerId = await getReportingManagerId(null, reportingManagerName);
    if (!reportingManagerId) {
      return res.status(404).json({ message: "Reporting manager details (ID) not found." });
    }

    const managerEmail = (
      await Employee.findOne({ employee_id: reportingManagerId })
        .select("employee_details.email")
        .lean()
    )?.employee_details.email;

    if (!managerEmail) {
      return res.status(404).json({ message: "Reporting manager email not found." });
    }

    // --- 3. Leave Balance Validation (Modify in memory ONLY) ---
    const leaveTypeLower = leave_type.toLowerCase().trim();
    const isCompOff = leaveTypeLower === "compoff";
    const requestType = isCompOff ? "CompOff" : "Leave";
    const balanceKey = isCompOff ? "compoff" : leaveTypeLower;

    const pendingFieldMap = {
      "annual leave": "balance_including_pending_leaves_Al",
      "sick leave": "balance_including_pending_leaves_SL",
      "maternity leave": "balance_including_pending_leaves_ML",
      "medical leave": "balance_including_pending_leaves_ML",
      "compoff": "balance_including_pending_leaves_CO",
    };

    let leaveBalanceDoc = null; 

    if (requestType !== "Regularise Attendance") {
      leaveBalanceDoc = await LeaveBalance.findOne({
        employeeId: requestor_employee_id,
        isActive: true,
      });

      if (!leaveBalanceDoc) return res.status(404).json({ message: "Leave balance not found." });

      const matchedLeaveType = leaveBalanceDoc.leaveDetails.find(
        (lt) => lt.leaveTypeId?.toString() === leave_type || lt.leaveTypeName?.toLowerCase() === balanceKey
      );

      if (!matchedLeaveType) {
        return res.status(400).json({ message: `No leave balance found for: ${leave_type}` });
      }
      if (matchedLeaveType.closingBalance < number_of_days) {
        return res.status(400).json({
          message: `Insufficient balance. Only ${matchedLeaveType.closingBalance} day(s) left.`,
        });
      }

      const pendingField = pendingFieldMap[balanceKey];

      if (pendingField && leaveBalanceDoc[pendingField] !== undefined) {
        // ✅ CORRECT: We ONLY update variables in memory here. No .save() is called.
        leaveBalanceDoc[pendingField] += number_of_days;
        matchedLeaveType.closingBalance -= number_of_days;
      } 
    }

    // --- 4. Format CompOff Data ---
    const getDayValue = (dayType) => {
      if (dayType === "full_day") return 1;
      if (["half_day", "first_session", "second_session"].includes(dayType)) return 0.5;
      return 0;
    };

    const compOffDataForSchema = [];

    if (isCompOff) {
      compOffDataForSchema.push({
        date: parsedStartDate,
        dayValue: number_of_days,
        claimed_amount: 0, 
      });
    }

    // --- 5. Create & Save Request ---
    const newRequest = new Request({
      requestor_id: requestor_employee_id,
      requestor_name: employee.employee_details.name,
      requestor_email: employee.employee_details.email,
      start_date: parsedStartDate,
      end_date: parsedEndDate,
      request_type: requestType,
      leave_type: isCompOff ? undefined : leave_type,
      number_of_days: number_of_days,
      reason: reason,
      ...(isCompOff && { compOffData: compOffDataForSchema }),
      list_of_approvers: [
        {
          employee_id: reportingManagerId,
          name: reportingManagerName,
          email_id: managerEmail,
        },
      ],
      reminder_days: 0,
      current_approver_id: reportingManagerId,
      completed_or_not: false,
      current_level: 1,
    });

    newRequest.encrypt_id = await encrypt(
      `${newRequest._id.toString()}_${newRequest.current_level}`
    );

    // ✅ FINAL SAFETY PATTERN:
    // 1. Save the request first.
    const savedRequest = await newRequest.save();

    // 2. Only if the request saves successfully, do we save the deducted balance.
    if (leaveBalanceDoc) {
      await leaveBalanceDoc.save();
    }

    // --- 6. Send Notifications ---
    // ✅ FIXED: Using 'savedRequest' instead of the undefined 'result' variable.
    const encrypt_id = await encrypt(
      `${savedRequest._id.toString()}_${savedRequest.current_level}`
    );

    await sendRequestNotification({
      requestType: `${requestType} Request`,
      employee,
      reportingManagerId,
      reportingManagerName,
      company,
      newRequest: savedRequest,
      encrypt_id,
      mailSubject: `${requestType} Request`,
      fcmTitle: `New ${requestType} Request`,
      fcmBody: `${employee.employee_details.name} applied for New ${requestType} Request`,
    });

    res.status(201).json({
      message: `${requestType} request created successfully`,
      data: savedRequest,
    });
  } catch (error) {
    console.error("❌ Error creating leave request:", error);
    res.status(500).json({
      message: "Server error",
      error: error.message,
    });
  }
};

module.exports.getAllLeaveRequests = async (req, res) => {
  try {
    const leaveRequests = await Request.find({ request_type: "Leave" }).sort({
      createdAt: -1,
    });

    res.status(200).json({
      message: "All leave requests fetched successfully",
      data: leaveRequests,
    });
  } catch (error) {
    console.error("Error fetching leave requests:", error);
    res.status(500).json({
      message: "Error fetching leave requests",
      error: error.message,
    });
  }
};

module.exports.getAllrequestInDateRange = async (req, res) => {
  try {
    const { startDate, endDate, companyCode, employeeId } = req.query;

    if (!startDate || !endDate || !companyCode || !employeeId) {
      return res.status(400).json({
        success: false,
        message: "startDate, endDate ,employeeId and companyCode are required",
      });
    }
    const fromDate = moment.utc(startDate).startOf("day").toDate();
    const toDate = moment.utc(endDate).endOf("day").toDate();
    console.log("fromDate", fromDate);
    console.log("toDate", toDate);

    const company = await Company.findOne({
      company_code: Number(companyCode),
    });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Compnay not found",
      });
    }

    const employee = await Employee.findOne({
      employee_id: employeeId,
    });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee Not found",
      });
    }
    const requests = await Request.find({
      requestor_id: employeeId,
      isApproved: true,
      start_date: { $gte: fromDate },
      end_date: { $lte: toDate },
    }).lean();

    if (!requests.length) {
      return res.status(404).json({
        success: false,
        message: "No requests found ",
      });
    }
    return res.status(200).json({
      success: true,
      message: "Month wise Requests of perticular User",
      data: requests,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message,
      message: "Error fetching leave requests in specific date range",
    });
  }
};

module.exports.WorkFromHome = async (req, res, next) => {
  try {
    const requestor_employee_id = req.cookies.employee_id;
    const requestor_company_code = req.cookies.companyCode;

    const { start_date, end_date, number_of_days, reason } = req.body;
    console.log("start_date", start_date);
    console.log("end_date", end_date);
    console.log("number_of_days", number_of_days);
    console.log(req.body, "req.body");

    // Parse dates directly from ISO format
    const parsedStartDate = new Date(start_date);
    const parsedEndDate = new Date(end_date);

    // Check if the dates are valid
    if (isNaN(parsedStartDate.getTime()) || isNaN(parsedEndDate.getTime())) {
      throw new Error("Invalid date format");
    }
    console.log("parsedStartDate", parsedStartDate);

    // find approvers from template applied to requestor
    const company = await Company.findOne({
      company_code: requestor_company_code,
    });

    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }
    // console.log("company", company);

    // Find the employee within the company's employees array
    const employee = company.employees.find(
      (employee) => employee.employee_id === requestor_employee_id,
    );

    if (!employee) {
      return res.status(404).json({ message: "Member not found" });
    }
    // console.log("employee", employee);
    console.log("employee group id", employee.group_id);

    // find group id
    const group_id = employee.group_id.toString();
    console.log("group_id", group_id);

    const group = await Group.findById(group_id);

    if (!group) {
      return res.status(404).json({
        message: "Invalid group id. Group doesn't exist",
      });
    }
    console.log("group", group);

    // find template id
    const wfh_template_id = group.wfh_template_id;

    // find template
    const template = await Template.findById(wfh_template_id);

    if (!template) {
      return res.json({
        message: "Can't apply for request, template not found.",
      });
    }

    const approvers_list = template.approvers;

    const new_request = new Request({
      requestor_id: requestor_employee_id,
      start_date: parsedStartDate,
      end_date: parsedEndDate,
      request_type: "WFH",
      number_of_days: number_of_days,
      reason: reason,
      list_of_approvers: approvers_list,
      reminder_days: template.reminder_days,
      current_approver_id: approvers_list[0].employee_id,
      completed_or_not: false,
      current_level: 1,
    });

    new_request.encrypt_id = await encrypt(
      `${new_request._id.toString()}_${new_request.current_level}`,
    );
    const result = await new_request.save();

    // fetch name from emp id
    const employee_data = await EmployeeIdToNameMapping.findOne({
      employee_id: requestor_employee_id,
    });

    const current_approver_data = await EmployeeIdToNameMapping.findOne({
      employee_id: approvers_list[0].employee_id,
    });

    const encrypt_id = await encrypt(
      `${result._id.toString()}_${result.current_level}`,
    );
    await sendRequestNotification({
      requestType: "WFH Request",
      employee,
      reportingManagerId,
      reportingManagerName,
      company,
      newRequest: result,
      encrypt_id,
      mailSubject: "WFH Request",
      fcmTitle: "WFH Request",
      fcmBody: `${employee.employee_details.name} applied for WFH`,
    });
    // await sendMailToUser(
    //   {
    //     request_type: "WFH Request",
    //     requested_by: `${employee_data.name} ( ${requestor_employee_id} )`,
    //     requested_to: `${current_approver_data.name} ( ${approvers_list[0].employee_id} )`,
    //     requested_on: new Date(),
    //     reciever_email_id: approvers_list[0].email_id,
    //     request_data: new_request,
    //     request_link: `${process.env.CLIENT_URL}/${encrypt_id}`,
    //     logo_url: company.logo_url,
    //   },
    //   "request"
    // );

    // Send a success response
    res.status(201).json({
      message: "Request created successfully",
      data: result,
    });
  } catch (error) {
    // Handle any errors
    console.error("Error creating request", error);
    res.status(500).json({
      message: "Error creating request",
      error: error.message,
    });
  }
};

// module.exports.newAsset = async (req, res, next) => {
//   try {
//     const requestor_employee_id = req.cookies.employee_id;
//     const requestor_company_code = req.cookies.companyCode;

//     if (!requestor_employee_id || !requestor_company_code) {
//       return res.status(401).json({ message: "Authentication required." });
//     }

//     const { asset_type, reason } = req.body;
//     if (!asset_type || !reason) {
//       return res
//         .status(400)
//         .json({ message: "Asset type and reason are required." });
//     }

//     const company = await Company.findOne({
//       company_code: requestor_company_code,
//       // "employees.employee_id": requestor_employee_id,
//     });
//   console.log("mycompany", company);
//     if (!company) {
//       return res
//         .status(404)
//         .json({ message: "Company or employee not found." });
//     }

//     const employee = await Employee.findOne(
//       (emp) => emp.employee_id === requestor_employee_id
//     );

//     // if (!employee?.group_id) {
//     //   return res
//     //     .status(404)
//     //     .json({ message: "Group ID not associated with the employee." });
//     // }

//     // Retrieve the reporting manager's name
//     const reportingManagerName = employee.official_details.reporting_manager; // Assuming this is the reporting manager's name
//     if (!reportingManagerName) {
//       return res
//         .status(404)
//         .json({ message: "Reporting manager not found for this employee." });
//     }

//     // Find the reporting manager's ID
//     const reportingManagerId = getReportingManagerId(
//      await Employee.find(),
//       reportingManagerName
//     );
//     if (!reportingManagerId) {
//       return res.status(404).json({
//         message: "Reporting manager details not found in employee database.",
//       });
//     }

//     // Set default value for reminder_days
//     const reminderDays = 0; // Default reminder days (can be adjusted)

//     // Create a new asset request
//     const new_request = new Request({
//       requestor_id: requestor_employee_id,
//       requestor_name: employee.employee_details.name,
//       requestor_email: employee.employee_details.email,
//       request_type: "New Asset",
//       new_asset_type: asset_type,
//       reason: reason,
//       list_of_approvers: [
//         {
//           employee_id: reportingManagerId,
//           name: reportingManagerName,
//           email_id: (
//             await Employee.findOne({ employee_id: reportingManagerId })
//           )?.employee_details.email,
//         },
//       ],
//       reminder_days: reminderDays,
//       current_approver_id: reportingManagerId,
//       completed_or_not: false,
//       current_level: 1,
//     });

//     new_request.encrypt_id = await encrypt(
//       `${new_request._id.toString()}_${new_request.current_level}`
//     );

//     const result = await new_request.save();
//     // console.log("New Asset Request Created:", result);

//     // Generate a dynamic URL with hash value
//     const encrypt_id = await encrypt(
//       `${result._id.toString()}_${result.current_level}`
//     );
//     await sendRequestNotification({
//       requestType: "New Asset Request",
//       employee,
//       reportingManagerId,
//       reportingManagerName,
//       company,
//       newRequest: result,
//       encrypt_id,
//       mailSubject: "New Asset Request",
//       fcmTitle: "New Asset Request",
//       fcmBody: `${employee.employee_details.name} applied for New Assets`,
//     });
//     // // Send an email to the reporting manager
//     // await sendMailToUser(
//     //   {
//     //     request_type: "New Asset Request",
//     //     requested_by: `${employee.employee_details.name} (${requestor_employee_id})`,
//     //     requested_to: `${reportingManagerName} (${reportingManagerId})`,
//     //     requested_on: new Date(),
//     //     reciever_email_id: company.employees.find(
//     //       (emp) => emp.employee_id === reportingManagerId
//     //     )?.employee_details.email,
//     //     request_data: new_request,
//     //     request_link: `${process.env.CLIENT_URL}/${encrypt_id}`,
//     //     logo_url: company.logo_url,
//     //   },
//     //   "request"
//     // );
//     // console.log("reportingManagerId", reportingManagerId);

//     // // Send FCM notification
//     // const managerTokens = await UserToken.find({
//     //   userId: reportingManagerId,
//     // }).select("token -_id");
//     // const tokenList = managerTokens.map((t) => t.token);
//     // console.log("tokenList", tokenList);
//     // console.log("managerTokens", managerTokens);

//     // if (tokenList.length > 0) {
//     //   await sendFCMNotification({
//     //     tokens: tokenList, // <--- use dynamic tokens
//     //     title: "New Asset Request",
//     //     body: `${employee.employee_details.name} applied for ${asset_type}`,
//     //     data: {
//     //       type: "new_request",
//     //       requestId: result._id.toString(),
//     //       approverId: reportingManagerId,
//     //       targetScreen: "RequestScreen",
//     //     },
//     //   });
//     // }

//     res.status(201).json({
//       message: "New asset request created successfully.",
//       data: result,
//     });
//   } catch (error) {
//     console.error("Error creating new asset request:", error);
//     res.status(500).json({
//       message: "Failed to create new asset request.",
//       error: error.message,
//     });
//   }
// };
module.exports.newAsset = async (req, res, next) => {
  try {
    const requestor_employee_id = req.cookies.employee_id;
    const requestor_company_code = req.cookies.companyCode;

    if (!requestor_employee_id || !requestor_company_code) {
      return res.status(401).json({ message: "Authentication required." });
    }

    const { asset_type, reason } = req.body;
    if (!asset_type || !reason) {
      return res
        .status(400)
        .json({ message: "Asset type and reason are required." });
    }

    const company = await Company.findOne({
      company_code: requestor_company_code,
    });

    console.log("mycompany", company);

    if (!company) {
      return res
        .status(404)
        .json({ message: "Company or employee not found." });
    }

    // ✅ FIXED: findOne with query object
    // const employee = await Employee.findOne({
    //   employee_id: requestor_employee_id,
    console.log("requestor_employee_id", requestor_employee_id);
    // });
    const employee = await Employee.findOne({
      employee_id: requestor_employee_id,
    });

    const reportingManagerName = employee.official_details.reporting_manager;
    if (!reportingManagerName) {
      return res
        .status(404)
        .json({ message: "Reporting manager not found for this employee." });
    }

    // ✅ FIXED: Execute find() first, then pass into function
    const allEmployees = await Employee.find();
    const reportingManagerId = await getReportingManagerId(
      allEmployees,
      reportingManagerName,
    );

    if (!reportingManagerId) {
      return res.status(404).json({
        message: "Reporting manager details not found in employee database.",
      });
    }

    const reminderDays = 0;

    const new_request = new Request({
      requestor_id: requestor_employee_id,
      requestor_name: employee.employee_details.name,
      requestor_email: employee.employee_details.email,
      request_type: "New Asset",
      new_asset_type: asset_type,
      reason: reason,
      list_of_approvers: [
        {
          employee_id: reportingManagerId,
          name: reportingManagerName,
          email_id: (
            await Employee.findOne({ employee_id: reportingManagerId })
          )?.employee_details.email,
        },
      ],
      reminder_days: reminderDays,
      current_approver_id: reportingManagerId,
      completed_or_not: false,
      current_level: 1,
    });

    new_request.encrypt_id = await encrypt(
      `${new_request._id.toString()}_${new_request.current_level}`,
    );

    const result = await new_request.save();

    const encrypt_id = await encrypt(
      `${result._id.toString()}_${result.current_level}`,
    );

    await sendRequestNotification({
      requestType: "New Asset Request",
      employee,
      reportingManagerId,
      reportingManagerName,
      company,
      newRequest: result,
      encrypt_id,
      mailSubject: "New Asset Request",
      fcmTitle: "New Asset Request",
      fcmBody: `${employee.employee_details.name} applied for New Assets`,
    });

    res.status(201).json({
      message: "New asset request created successfully.",
      data: result,
    });
  } catch (error) {
    console.error("Error creating new asset request:", error);
    res.status(500).json({
      message: "Failed to create new asset request.",
      error: error.message,
    });
  }
};

module.exports.repairAsset = async (req, res, next) => {
  try {
    const requestor_employee_id = req.cookies.employee_id;
    const requestor_company_code = req.cookies.companyCode;

    const { selected_asset, reason } = req.body;

    // Find the company based on the company code
    const company = await Company.findOne({
      company_code: requestor_company_code,
    });

    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    // Find the employee within the company's employees array
    // const employee = company.employees.find(
    //   (employee) => employee.employee_id === requestor_employee_id
    // );
    // ✅ FIXED: findOne with query object
    const employee = await Employee.findOne({
      employee_id: requestor_employee_id,
    });

    if (!employee) {
      return res.status(404).json({ message: "Member not found" });
    }

    // Get the reporting manager's name
    const reportingManagerName = employee.official_details.reporting_manager; // Assuming this is the reporting manager's name
    if (!reportingManagerName) {
      return res
        .status(404)
        .json({ message: "Reporting manager not found for this employee." });
    }

    // Find the reporting manager's ID
    // const reportingManagerId = getReportingManagerId(
    //   company.employees,
    //   reportingManagerName
    // );
    const allEmployees = await Employee.find();
    const reportingManagerId = await getReportingManagerId(
      allEmployees,
      reportingManagerName,
    );
    if (!reportingManagerId) {
      return res.status(404).json({
        message: "Reporting manager details not found in employee database.",
      });
    }

    // Create a new repair request instance
    const new_request = new Request({
      requestor_id: requestor_employee_id,
      requestor_name: employee.employee_details.name,
      requestor_email: employee.employee_details.email,
      request_type: "Asset Repair",
      repair_asset: {
        brand_name: selected_asset.brand_name,
        model_number: selected_asset.model_number,
        asset_id: selected_asset._id,
      },
      reason: reason,
      list_of_approvers: [
        {
          employee_id: reportingManagerId,
          name: reportingManagerName,
          // email_id: company.employees.find(
          //   (emp) => emp.employee_id === reportingManagerId
          // )?.employee_details.email,
          email_id: (
            await Employee.findOne({ employee_id: reportingManagerId })
          )?.employee_details.email,
        },
      ],
      reminder_days: 0, // Default reminder days (can be adjusted)
      current_approver_id: reportingManagerId,
      current_level: 1,
    });

    new_request.encrypt_id = await encrypt(
      `${new_request._id.toString()}_${new_request.current_level}`,
    );

    // Save the new request to the database
    const result = await new_request.save();
    // Fetch name from employee ID
    const employee_data = await EmployeeIdToNameMapping.findOne({
      employee_id: requestor_employee_id,
    });

    const current_approver_data = await EmployeeIdToNameMapping.findOne({
      employee_id: reportingManagerId,
    });

    // Generate dynamic URL with hash value
    const encrypt_id = await encrypt(
      `${result._id.toString()}_${result.current_level}`,
    );
    await sendRequestNotification({
      requestType: "Repair Asset Request",
      employee,
      reportingManagerId,
      reportingManagerName,
      company,
      newRequest: result,
      encrypt_id,
      mailSubject: "Repair Asset Request",
      fcmTitle: "Repair Asset Request",
      fcmBody: `${employee.employee_details.name} applied for Repair Asset `,
    });
    // Send email to the reporting manager (the first approver)
    // await sendMailToUser(
    //   {
    //     request_type: "Repair Asset Request",
    //     requested_by: `${employee_data.name} ( ${requestor_employee_id} )`,
    //     requested_to: `${current_approver_data.name} ( ${reportingManagerId} )`,
    //     requested_on: new Date(),
    //     reciever_email_id: company.employees.find(
    //       (emp) => emp.employee_id === reportingManagerId
    //     )?.employee_details.email,
    //     request_data: new_request,
    //     request_link: `${process.env.CLIENT_URL}/${encrypt_id}`,
    //     logo_url: company.logo_url,
    //   },
    //   "request"
    // );

    // Send a success response
    res.status(201).json({
      message: "Request created successfully",
      data: result,
    });
  } catch (error) {
    // Handle any errors
    console.error("Error creating request", error);
    res.status(500).json({
      message: "Error creating request",
      error: error.message,
    });
  }
};

// module.exports.requestToHR = async (req, res, next) => {
//   try {
//     const requestor_employee_id = req.cookies.employee_id;
//     const requestor_company_code = req.cookies.companyCode;

//     const { subject, reason } = req.body;

//     // Find the company based on the company code
//     const company = await Company.findOne({
//       company_code: requestor_company_code,
//     });

//     if (!company) {
//       return res.status(404).json({ message: "Company not found" });
//     }

//     // Find the employee within the company's employees array
//     const employee = company.employees.find(
//       (employee) => employee.employee_id === requestor_employee_id
//     );

//     if (!employee) {
//       return res.status(404).json({ message: "Member not found" });
//     }

//     // Get the reporting manager's name
//     const reportingManagerName = employee.official_details.reporting_manager; // Assuming this is the reporting manager's name
//     if (!reportingManagerName) {
//       return res
//         .status(404)
//         .json({ message: "Reporting manager not found for this employee." });
//     }

//     // Find the reporting manager's ID
//     const reportingManagerId = getReportingManagerId(
//       company.employees,
//       reportingManagerName
//     );
//     if (!reportingManagerId) {
//       return res.status(404).json({
//         message: "Reporting manager details not found in employee database.",
//       });
//     }

//     // Create a new HR request instance
//     const new_request = new Request({
//       requestor_id: requestor_employee_id,
//       request_type: "HR",
//       subject: subject,
//       reason: reason,
//       list_of_approvers: [
//         {
//           employee_id: reportingManagerId,
//           name: reportingManagerName,
//           email_id: company.employees.find(
//             (emp) => emp.employee_id === reportingManagerId
//           )?.employee_details.email,
//         },
//       ],
//       reminder_days: 0, // Default reminder days (can be adjusted)
//       current_approver_id: reportingManagerId,
//       completed_or_not: false,
//       current_level: 1,
//     });

//     new_request.encrypt_id = await encrypt(
//       `${new_request._id.toString()}_${new_request.current_level}`
//     );

//     // Save the new request to the database
//     const result = await new_request.save();

//     // Fetch name from employee ID
//     const employee_data = await EmployeeIdToNameMapping.findOne({
//       employee_id: requestor_employee_id,
//     });

//     // Fetch the reporting manager's data
//     const current_approver_data = await EmployeeIdToNameMapping.findOne({
//       employee_id: reportingManagerId,
//     });

//     // Generate dynamic URL with hash value
//     const encrypt_id = await encrypt(
//       `${result._id.toString()}_${result.current_level}`
//     );

//     // Send email to the reporting manager (the first approver)
//     await sendMailToUser(
//       {
//         request_type: "New HR Request",
//         requested_by: `${employee_data.name} ( ${requestor_employee_id} )`,
//         requested_to: `${current_approver_data.name} ( ${reportingManagerId} )`,
//         requested_on: new Date(),
//         reciever_email_id: company.employees.find(
//           (emp) => emp.employee_id === reportingManagerId
//         )?.employee_details.email,
//         request_data: new_request,
//         request_link: `${process.env.CLIENT_URL}/${encrypt_id}`,
//         logo_url: company.logo_url,
//       },
//       "request"
//     );

//     // Send a success response
//     res.status(201).json({
//       message: "Request created successfully",
//       data: result,
//     });
//   } catch (error) {
//     // Handle any errors
//     console.error("Error creating request", error);
//     res.status(500).json({
//       message: "Error creating request",
//       error: error.message,
//     });
//   }
// };
module.exports.requestToHR = async (req, res, next) => {
  try {
    const requestor_employee_id = req.cookies.employee_id;
    const requestor_company_code = req.cookies.companyCode;

    const { subject, reason } = req.body;

    // Find the company based on the company code
    const company = await Company.findOne({
      company_code: requestor_company_code,
    });

    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    // Find the employee within the company's employees array
    // const employee = company.employees.find(
    //   (employee) => employee.employee_id === requestor_employee_id
    // );
    // ✅ FIXED: findOne with query object
    const employee = await Employee.findOne({
      employee_id: requestor_employee_id,
    });

    if (!employee) {
      return res.status(404).json({ message: "Member not found" });
    }

    // Get the reporting manager's name
    const reportingManagerName = employee.official_details.reporting_manager; // Assuming this is the reporting manager's name
    if (!reportingManagerName) {
      return res
        .status(404)
        .json({ message: "Reporting manager not found for this employee." });
    }

    // Find the reporting manager's ID
    // const reportingManagerId = getReportingManagerId(
    //   company.employees,
    //   reportingManagerName
    // );

    // ✅ FIXED: Execute find() first, then pass into function
    const allEmployees = await Employee.find();
    const reportingManagerId = await getReportingManagerId(
      allEmployees,
      reportingManagerName,
    );
    if (!reportingManagerId) {
      return res.status(404).json({
        message: "Reporting manager details not found in employee database.",
      });
    }

    // Create a new HR request instance
    const new_request = new Request({
      requestor_id: requestor_employee_id,
      requestor_name: employee.employee_details.name,
      requestor_email: employee.employee_details.email,
      request_type: "HR",
      subject: subject,
      reason: reason,
      list_of_approvers: [
        {
          employee_id: reportingManagerId,
          name: reportingManagerName,
          // email_id: company.employees.find(
          //   (emp) => emp.employee_id === reportingManagerId
          // )?.employee_details.email,
          email_id: (
            await Employee.findOne({ employee_id: reportingManagerId })
          )?.employee_details.email,
        },
      ],
      reminder_days: 0, // Default reminder days (can be adjusted)
      current_approver_id: reportingManagerId,
      completed_or_not: false,
      current_level: 1,
    });

    new_request.encrypt_id = await encrypt(
      `${new_request._id.toString()}_${new_request.current_level}`,
    );

    // Save the new request to the database
    const result = await new_request.save();

    // Fetch name from employee ID
    const employee_data = await EmployeeIdToNameMapping.findOne({
      employee_id: requestor_employee_id,
    });

    // Fetch the reporting manager's data
    const current_approver_data = await EmployeeIdToNameMapping.findOne({
      employee_id: reportingManagerId,
    });

    // Generate dynamic URL with hash value
    const encrypt_id = await encrypt(
      `${result._id.toString()}_${result.current_level}`,
    );
    await sendRequestNotification({
      requestType: "New HR Request",
      employee,
      reportingManagerId,
      reportingManagerName,
      company,
      newRequest: result,
      encrypt_id,
      mailSubject: "New HR Request",
      fcmTitle: "New HR Request",
      fcmBody: `${employee.employee_details.name} applied for New HR Request`,
    });
    // // Send email to the reporting manager (the first approver)
    // await sendMailToUser(
    //   {
    //     request_type: "New HR Request",
    //     requested_by: `${employee_data.name} ( ${requestor_employee_id} )`,
    //     requested_to: `${current_approver_data.name} ( ${reportingManagerId} )`,
    //     requested_on: new Date(),
    //     reciever_email_id: company.employees.find(
    //       (emp) => emp.employee_id === reportingManagerId
    //     )?.employee_details.email,
    //     request_data: new_request,
    //     request_link: `${process.env.CLIENT_URL}/${encrypt_id}`,
    //     logo_url: company.logo_url,
    //   },
    //   "request"
    // );

    // Send a success response
    res.status(201).json({
      message: "Request created successfully",
      data: result,
    });
  } catch (error) {
    // Handle any errors
    console.error("Error creating request", error);
    res.status(500).json({
      message: "Error creating request",
      error: error.message,
    });
  }
};

function canApplyRegularization(attendance) {
  if (!attendance) {
    console.log("Attendance: NOT FOUND → Treated as Absent");
    return true;
  }

  console.log("Attendance found:", {
    punch_in: attendance.punch_in_time,
    punch_out: attendance.punch_out_time,
    status: attendance.status,
  });

  const hasPunchIn = !!attendance.punch_in_time;
  const hasPunchOut = !!attendance.punch_out_time;

  // Allow if one punch is missing
  if (hasPunchIn && !hasPunchOut) return true;
  if (!hasPunchIn && hasPunchOut) return true;

  return false;
}

/**
 * FIX: Normalizes date to Midday UTC to prevent timezone shifts
 * from pushing the date to the previous day in MongoDB.
 */
function normalizeDate(dateStr) {
  // input: "2026-1-1"
  const [year, month, day] = dateStr.split("-").map(Number);

  // We set the time to 12:00:00 UTC.
  // This provides a 12-hour buffer so timezone offsets (like IST -5:30)
  // will never push the date into the previous or next day.
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

module.exports.regulariseAttendance = async (req, res, next) => {
  try {
    const requestor_employee_id = req.cookies.employee_id;
    const requestor_company_code = req.cookies.companyCode;

    const { regulariseData } = req.body;
    // console.log("Received Data from Frontend:", regulariseData);

    if (!Array.isArray(regulariseData) || regulariseData.length === 0) {
      return res.status(400).json({ message: "Invalid or empty request data" });
    }

    const company = await Company.findOne({
      company_code: requestor_company_code,
    });
    if (!company) return res.status(404).json({ message: "Company not found" });

    const employee = await Employee.findOne({
      employee_id: requestor_employee_id,
    });
    if (!employee) return res.status(404).json({ message: "Member not found" });

    const reportingManagerName = employee.official_details.reporting_manager;
    if (!reportingManagerName) {
      return res.status(404).json({ message: "Reporting manager not found." });
    }

    const allEmployees = await Employee.find();
    // console.log("allemployees " , allEmployees);
    // console.log("reportingManagerName",reportingManagerName)
    // Assuming getReportingManagerId is a helper available in your scope
    const reportingManagerId = await getReportingManagerId(
      allEmployees,
      reportingManagerName,
    );

    if (!reportingManagerId) {
      return res
        .status(404)
        .json({ message: "Reporting manager details not found." });
    }

    // --- Validation and Data Transformation ---
    const processedRegulariseData = [];

    for (const entry of regulariseData) {
      const { date, punch_in_time, punch_out_time, working_hours, reason } =
        entry;

      // Create UTC safe date
      const utcDate = normalizeDate(date);

      // Define range for search (Start of day to End of day UTC)
      const startOfDay = new Date(utcDate);
      startOfDay.setUTCHours(0, 0, 0, 0);
      const endOfDay = new Date(utcDate);
      endOfDay.setUTCHours(23, 59, 59, 999);

      const attendance = await Attendance.findOne({
        employee_Id: requestor_employee_id,
        company_code: requestor_company_code,
        date: { $gte: startOfDay, $lte: endOfDay },
      });

      if (!canApplyRegularization(attendance)) {
        return res.status(400).json({
          message: `Regularization not allowed for ${date}. Full attendance already exists.`,
        });
      }

      // Push normalized data to a new array to be saved
      processedRegulariseData.push({
        date: utcDate, // Saved as Jan 1st 12:00 UTC
        punch_in_time,
        punch_out_time,
        working_hours,
        reason,
      });
    }

    // Create the request
    const new_request = new Request({
      requestor_id: requestor_employee_id,
      requestor_name: employee.employee_details.name,
      requestor_email: employee.employee_details.email,
      request_type: "Regularise Attendance",
      start_date: processedRegulariseData[0].date, // Use the first date for sorting/filtering
      end_date: processedRegulariseData[0].date, // Use the last date for sorting/filtering
      regulariseData: processedRegulariseData, // Use the processed dates
      list_of_approvers: [
        {
          employee_id: reportingManagerId,
          name: reportingManagerName,
          email_id: (
            await Employee.findOne({ employee_id: reportingManagerId })
          )?.employee_details.email,
        },
      ],
      current_approver_id: reportingManagerId,
      completed_or_not: false,
      current_level: 1,
    });

    // Handle Encryption (Assuming encrypt function exists)
    const raw_id = new_request._id.toString();
    new_request.encrypt_id = await encrypt(`${raw_id}_1`);

    const result = await new_request.save();

    // Notify
    await sendRequestNotification({
      requestType: "Regularization Attendance",
      employee,
      reportingManagerId,
      reportingManagerName,
      company,
      newRequest: result,
      encrypt_id: result.encrypt_id,
      mailSubject: "Attendance Regularization Request",
      fcmTitle: "Regularization Request",
      fcmBody: `${employee.employee_details.name} applied for Attendance Regularization`,
    });

    res.status(201).json({
      message: "Request created successfully",
      data: result,
    });
  } catch (error) {
    console.error("Error creating request:", error);
    res.status(500).json({
      message: "Internal Server Error",
      error: error.message,
    });
  }
};
module.exports.getAllRegularizationRequests = async (req, res) => {
  try {
    const { employeeIdentifier, startDate, endDate, status } = req.query;

    const companyCode = req.cookies?.companyCode;

    if (!companyCode) {
      return res.status(401).json({
        message: "Company context missing. Please login again.",
      });
    }

    // 1️⃣ Resolve company_id from companyCode
    const company = await Company.findOne(
      { company_code: companyCode },
      { _id: 1 },
    ).lean();

    if (!company) {
      return res.status(404).json({ message: "Company not found." });
    }

    // 2️⃣ Fetch employees of this company
    const companyEmployees = await Employee.find(
      { company_id: company._id },
      { employee_id: 1 },
    ).lean();

    const companyEmployeeIds = companyEmployees.map((emp) => emp.employee_id);

    if (!companyEmployeeIds.length) {
      return res.status(200).json({
        message: "No employees found for this company.",
        data: [],
      });
    } // Base query
    const query = {
      request_type: "Regularise Attendance",
      requestor_id: { $in: companyEmployeeIds },
    };

    // -------- DATE RANGE (Default: last 7 days) --------
    let filterStartDate = startDate;
    let filterEndDate = endDate;

    if (!filterStartDate && !filterEndDate) {
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      filterEndDate = today;

      const sevenDaysAgo = new Date(today);
      sevenDaysAgo.setDate(today.getDate() - 6);
      sevenDaysAgo.setHours(0, 0, 0, 0);
      filterStartDate = sevenDaysAgo;
    }

    if (filterStartDate || filterEndDate) {
      query.raised_on = {};

      if (filterStartDate) {
        query.raised_on.$gte = new Date(filterStartDate);
      }
      if (filterEndDate) {
        query.raised_on.$lte = new Date(filterEndDate);
      }
    }

    // -------- EMPLOYEE FILTER --------
    if (employeeIdentifier) {
      const trimmed = employeeIdentifier.trim();

      const employees = await Employee.find({
        $or: [
          { employee_id: trimmed },
          {
            "employee_details.name": {
              $regex: new RegExp(trimmed, "i"),
            },
          },
        ],
      })
        .select("employee_id")
        .lean();

      const employeeIds = employees.map((e) => e.employee_id);

      if (!employeeIds.length) {
        return res.status(200).json({
          message: "No requests found for given employee.",
          data: [],
        });
      }

      query.requestor_id = { $in: employeeIds };
    }

    // -------- STATUS FILTER --------
    if (status) {
      const s = status.toLowerCase();

      if (s === "pending") {
        query.completed_or_not = false;
      }
      if (s === "approved") {
        query.completed_or_not = true;
        query.isApproved = true;
      }
      if (s === "rejected") {
        query.completed_or_not = true;
        query.isApproved = false;
      }
    }

    // -------- FETCH REQUESTS --------
    const requests = await Request.find(query)
      .select("-encrypt_id") // 🔥 IMPORTANT: avoid decrypt issues
      .sort({ raised_on: -1 })
      .lean();

    return res.status(200).json({
      message: "Regularization requests fetched successfully",
      count: requests.length,
      data: requests,
    });
  } catch (error) {
    console.error("❌ Error fetching regularization requests:", error);
    res.status(500).json({
      message: "Server error while fetching regularization requests",
      error: error.message,
    });
  }
};
module.exports.downloadRegularizationExcel = async (req, res) => {
  try {
    const { employeeIdentifier, startDate, endDate, status } = req.query;

    const companyCode = req.cookies?.companyCode;

    if (!companyCode) {
      return res.status(401).json({
        message: "Company context missing. Please login again.",
      });
    }

    // 1️⃣ Resolve company_id from companyCode
    const company = await Company.findOne(
      { company_code: companyCode },
      { _id: 1 },
    ).lean();

    if (!company) {
      return res.status(404).json({ message: "Company not found." });
    }

    // 2️⃣ Fetch employees of this company
    const companyEmployees = await Employee.find(
      { company_id: company._id },
      { employee_id: 1 },
    ).lean();

    const companyEmployeeIds = companyEmployees.map((emp) => emp.employee_id);

    if (!companyEmployeeIds.length) {
      return res.status(200).json({
        message: "No employees found for this company.",
        data: [],
      });
    }
    // Base query
    const query = {
      request_type: "Regularise Attendance",
      requestor_id: { $in: companyEmployeeIds },
    };

    let filterStartDate = startDate;
    let filterEndDate = endDate;

    // Default to Last 7 Days Range
    if (!filterStartDate && !filterEndDate) {
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      filterEndDate = today.toISOString();

      const sevenDaysAgo = new Date(today);
      sevenDaysAgo.setDate(today.getDate() - 6);
      sevenDaysAgo.setHours(0, 0, 0, 0);
      filterStartDate = sevenDaysAgo.toISOString();
    }

    // Filter by Employee Identifier
    if (employeeIdentifier) {
      const trimmedIdentifier = employeeIdentifier.trim();
      const employeeMatch = await Employee.find({
        $or: [
          { employee_id: trimmedIdentifier },
          {
            "employee_details.name": {
              $regex: new RegExp(trimmedIdentifier, "i"),
            },
          },
        ],
      })
        .select("employee_id")
        .lean();

      const employeeIds = employeeMatch.map((emp) => emp.employee_id);
      if (employeeIds.length > 0) {
        query.requestor_id = { $in: employeeIds };
      } else {
        return res
          .status(404)
          .json({ success: false, message: "No employee found." });
      }
    }

    // Filter by Date Range (raised_on)
    if (filterStartDate || filterEndDate) {
      query.raised_on = {};
      if (filterStartDate) query.raised_on.$gte = new Date(filterStartDate);
      if (filterEndDate) {
        const end = endDate ? new Date(endDate) : new Date(filterEndDate);
        if (endDate) end.setDate(end.getDate() + 1);
        query.raised_on.$lt = end;
      }
    }

    // Filter by Status
    if (status) {
      const s = status.toLowerCase();
      if (s === "pending") query.completed_or_not = false;
      else if (s === "approved") {
        query.completed_or_not = true;
        query.isApproved = true;
      } else if (s === "rejected") {
        query.completed_or_not = true;
        query.isApproved = false;
      }
    }

    // --- 2. FETCH DATA ---
    const data = await Request.find(query)
      .select("-encrypt_id") // Avoid Decryption issues
      .sort({ raised_on: -1 })
      .lean();

    if (!data || data.length === 0) {
      return res
        .status(404)
        .json({ message: "No records found.", success: false });
    }

    // --- 3. DATA MAPPING ---
    const formattedData = data.map((doc) => {
      // Find action (Accepted/Rejected)
      const actionData =
        doc.accepted_array.length > 0
          ? doc.accepted_array[doc.accepted_array.length - 1]
          : doc.rejected_array.length > 0
            ? doc.rejected_array[doc.rejected_array.length - 1]
            : {};

      // Determine Approver
      let approverName = "Pending Assignment";
      if (doc.completed_or_not) {
        approverName = actionData.approver_name || "N/A";
      } else {
        const currentApprover = doc.list_of_approvers.find(
          (app) => app.employee_id === doc.current_approver_id,
        );
        if (currentApprover) approverName = currentApprover.name;
      }

      // Format Regularization Details (Date, In, Out, Reason)
      const regDetails =
        doc.regulariseData
          ?.map((item) => {
            const dateStr = item.date
              ? new Date(item.date).toISOString().split("T")[0]
              : "N/A";
            return `${dateStr} [In: ${item.punch_in_time}, Out: ${item.punch_out_time}]`;
          })
          .join("\n") || "N/A";

      // Collective reasons if multiple
      const collectiveReason =
        doc.regulariseData
          ?.map((item) => item.reason)
          .filter(Boolean)
          .join(", ") ||
        doc.reason ||
        "N/A";

      return {
        requestor_id: doc.requestor_id,
        requestor_name: doc.requestor_name,
        raised_on: doc.raised_on
          ? doc.raised_on.toISOString().split("T")[0]
          : "N/A",
        regularization_details: regDetails,
        approver_name: approverName,
        status:
          doc.isApproved === true
            ? "Approved"
            : doc.isApproved === false
              ? "Rejected"
              : "Pending",
        reason: collectiveReason,
        action_date: actionData.action_date
          ? actionData.action_date.toISOString().split("T")[0]
          : "N/A",
        remarks: actionData.remarks || "N/A",
      };
    });

    // --- 4. EXCEL GENERATION ---
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Regularization Report");

    worksheet.columns = [
      { header: "Employee ID", key: "requestor_id", width: 15 },
      { header: "Employee Name", key: "requestor_name", width: 25 },
      { header: "Applied On", key: "raised_on", width: 15 },
      {
        header: "Regularization Details (Date, In/Out)",
        key: "regularization_details",
        width: 45,
      },
      { header: "Approver Name", key: "approver_name", width: 20 },
      { header: "Status", key: "status", width: 15 },
      { header: "Reason", key: "reason", width: 30 },
      { header: "Action Date", key: "action_date", width: 15 },
      { header: "Remarks", key: "remarks", width: 30 },
    ];

    // Enable Text Wrap for the Details column
    worksheet.getColumn("regularization_details").alignment = {
      wrapText: true,
      vertical: "middle",
    };

    worksheet.addRows(formattedData);
    worksheet.getRow(1).font = { bold: true };

    // --- 5. FILE DOWNLOAD ---
    const fileName = `Regularization_Report_${Date.now()}.xlsx`;
    const filePath = path.join(__dirname, "..", "public", "uploads", fileName);

    await workbook.xlsx.writeFile(filePath);

    res.download(filePath, fileName, (err) => {
      if (err) console.error("Download Error:", err);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    });
  } catch (error) {
    console.error("Excel Generation Error:", error);
    res
      .status(500)
      .json({ message: "Error generating Excel", error: error.message });
  }
};

module.exports.applyCompOff = async (req, res, next) => {
  try {
    const requestor_employee_id = req.cookies.employee_id;
    const requestor_company_code = req.cookies.companyCode;
    const { compOffData } = req.body; // Receive compOffData (with dayValue) and the overall reason

    if (!Array.isArray(compOffData) || compOffData.length === 0) {
      return res
        .status(400)
        .json({ message: "Invalid or empty request data." });
    }

    // --- Setup & Fetch Data (Simplified Logs for Clarity) ---
    const company = await Company.findOne({
      company_code: requestor_company_code,
    });
    if (!company) return res.status(404).json({ message: "Company not found" });

    const employee = await Employee.findOne({
      employee_id: requestor_employee_id,
    }).lean();
    if (!employee)
      return res.status(404).json({ message: "Employee not found." });

    const reportingManagerName =
      employee.official_details.reporting_manager?.trim();
    let reportingManager = await Employee.findOne({
      "employee_details.name": reportingManagerName,
      company_id: company._id,
    });

    const reportingManagerId = reportingManager?.employee_id;

    if (!reportingManagerId) {
      console.log(
        "❌ Reporting manager details not found for name:",
        reportingManagerName,
      );
      return res
        .status(404)
        .json({ message: "Reporting manager details not found." });
    }

    // --- Manager Setup ---
    const list_of_approvers = [
      {
        employee_id: reportingManager.employee_id,
        name: reportingManager.employee_details.name,
        email_id: reportingManager.employee_details.email,
      },
    ];

    // 🚀 CORE LOGIC: Calculate Total Days and Prepare Data
    const totalDays = compOffData.reduce(
      (sum, entry) => sum + (entry.dayValue || 0),
      0,
    );

    // 🚀 CREATE THE SINGLE REQUEST (Manager sees only this one)
    const new_request = new Request({
      requestor_id: requestor_employee_id,
      requestor_name: employee.employee_details.name,
      requestor_email: employee.employee_details.email,
      
      // This request serves as the credit request
      request_type: "apply_CompOff",
      number_of_days: totalDays,
      // reason: reason,

      // 🚀 The list of dates/credits is stored directly here
      // Ensure compOffData entries conform to CompOffDateSchema (with dayValue, 1 or 0.5)
      compOffData: compOffData,

      list_of_approvers: list_of_approvers,
      current_approver_id: reportingManagerId,
      completed_or_not: false,
      current_level: 1,
      // is_audit_trail defaults to false (visible)
    });

    new_request.encrypt_id = await encrypt(
      `${new_request._id.toString()}_${new_request.current_level}`,
    );

    // Save the single request
    const result = await new_request.save();

    // --- Send Notification ---
    const encrypt_id = new_request.encrypt_id; // Already computed

    await sendRequestNotification({
      requestType: `CompOff Credit Request (${totalDays} days)`,
      employee,
      reportingManagerId,
      reportingManagerName: reportingManager.employee_details.name,
      reportingManagerEmail: reportingManager.employee_details.email,
      company,
      newRequest: result,
      encrypt_id,
      mailSubject: `New CompOff Credit Request (${totalDays} days)`,
      fcmTitle: "New CompOff Credit Request",
      fcmBody: `${employee.employee_details.name} applied for CompOff Credit for ${totalDays} dates.`,
    });

    // --- Send final response ---
    res.status(201).json({
      message: `CompOff Credit request created successfully for ${totalDays} days.`,
      data: result,
    });
  } catch (error) {
    console.error("❌ Error creating CompOff request:", error);
    res.status(500).json({
      message: "Error creating CompOff request",
      error: error.message,
    });
  }
};

module.exports.getAppliedCompOff = async (req, res, next) => {
  try {
    const {
      employeeIdentifier, // Employee Name or ID
      startDate, // Start of the filter range (optional)
      endDate, // End of the filter range (optional)
      status, // Filter by status (e.g., "Pending", "Approved", "Rejected")
    } = req.query;

    // Base query: Must be a CompOff Credit Request
    const query = {
      request_type: "apply_CompOff",
    };

    // --- NEW: Default to Last 7 Days Range (if no custom dates are provided) ---
    let filterStartDate = startDate;
    let filterEndDate = endDate;

    if (!filterStartDate && !filterEndDate) {
      // Calculate today's date
      const today = new Date();
      // Set time to end of today (23:59:59.999)
      today.setHours(23, 59, 59, 999);
      filterEndDate = today.toISOString();

      // Calculate 7 days ago (to include the current day, we look back 6 full days)
      const sevenDaysAgo = new Date(today);
      sevenDaysAgo.setDate(today.getDate() - 6);
      // Set time to start of that day (00:00:00.000)
      sevenDaysAgo.setHours(0, 0, 0, 0);
      filterStartDate = sevenDaysAgo.toISOString();
    }

    // --- 1. Filter by Employee Identifier ---
    if (employeeIdentifier) {
      const trimmedIdentifier = employeeIdentifier.trim();

      // Try to find employee by ID or Name
      const employeeMatch = await Employee.find({
        $or: [
          { employee_id: trimmedIdentifier },
          {
            "employee_details.name": {
              $regex: new RegExp(trimmedIdentifier, "i"),
            },
          },
        ],
      })
        .select("employee_id")
        .lean();

      const employeeIds = employeeMatch.map((emp) => emp.employee_id);

      if (employeeIds.length > 0) {
        query.requestor_id = { $in: employeeIds };
      } else {
        // If no employee found, return empty results immediately
        return res.status(200).json({
          message: "No requests found for the specified employee.",
          data: [],
        });
      }
    }
    // --- 2. Filter by Date Range (raised_on) - MODIFIED TO USE NEW VARIABLES ---
    if (filterStartDate || filterEndDate) {
      query.raised_on = {};

      if (filterStartDate) {
        // $gte checks for raised_on >= start date/time (00:00:00.000)
        query.raised_on.$gte = new Date(filterStartDate);
      }
      if (filterEndDate) {
        // $lt checks for raised_on < end date/time (e.g., start of next day)
        const end = new Date(filterEndDate);
        // The new logic above already sets the time to 23:59:59.999 for filterEndDate,
        // so we can use $lte if the end variable's time part is the end of the day.
        // However, for consistency and robustness, let's revert to the original $lt logic
        // but use the calculated filterEndDate for $lt, which is more reliable
        // when filtering by 'raised_on' (a timestamp).

        // If filterEndDate is from the query (a date string), we calculate the next day.
        // If it's the auto-calculated date (which is already set to 23:59:59.999),
        // we'll stick to that.

        // A safe approach for dates from query is:
        if (endDate) {
          // Use original logic to include the whole day
          const endDay = new Date(endDate);
          endDay.setDate(endDay.getDate() + 1); // Go to the next day
          query.raised_on.$lt = endDay;
        } else {
          // Use the auto-calculated end date (which is 23:59:59.999 today)
          query.raised_on.$lte = new Date(filterEndDate);
        }
      }
    } // --- 3. Filter by Status ---
    if (status) {
      const lowerStatus = status.toLowerCase();
      if (lowerStatus === "pending") {
        query.completed_or_not = false;
      } else if (lowerStatus === "approved") {
        query.completed_or_not = true;
        query.isApproved = true;
      } else if (lowerStatus === "rejected") {
        query.completed_or_not = true;
        query.isApproved = false;
      }
    }

    // --- Execute Query ---
    const requests = await Request.find(query)
      .sort({ raised_on: -1 }) // Sort by newest first
      .lean();

    if (!requests.length) {
      return res.status(200).json({
        message: "No CompOff credit requests found matching criteria.",
        data: [],
      });
    }

    res.status(200).json({
      message: "Successfully retrieved CompOff requests.",
      data: requests,
    });
  } catch (error) {
    console.error("❌ Error fetching applied CompOff requests:", error);
    res.status(500).json({
      message: "Server error while fetching requests",
      error: error.message,
    });
  }
};

// --- API 3: Download CompOff Requests (Excel) ---
module.exports.downloadCompOffRequestsExcel = async (req, res) => {
  try {
    const { employeeIdentifier, startDate, endDate, status } = req.query;

    // Note: You should ideally verify the user's companyCode via middleware/session
    // if it's required for the database query (though not explicitly shown in your CompOff query).

    // --- 1. BUILD THE QUERY (REUSING getAppliedCompOff logic) ---
    const query = { request_type: "apply_CompOff" };
    let filterStartDate = startDate;
    let filterEndDate = endDate;

    // Default to Last 7 Days Range if no custom dates are provided
    if (!filterStartDate && !filterEndDate) {
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      filterEndDate = today.toISOString();

      const sevenDaysAgo = new Date(today);
      sevenDaysAgo.setDate(today.getDate() - 6);
      sevenDaysAgo.setHours(0, 0, 0, 0);
      filterStartDate = sevenDaysAgo.toISOString();
    }

    // Filter by Employee Identifier (Simplified for brevity, assuming you have access to Employee model)
    if (employeeIdentifier) {
      const trimmedIdentifier = employeeIdentifier.trim();
      const employeeMatch = await Employee.find({
        $or: [
          { employee_id: trimmedIdentifier },
          {
            "employee_details.name": {
              $regex: new RegExp(trimmedIdentifier, "i"),
            },
          },
        ],
      })
        .select("employee_id")
        .lean();

      const employeeIds = employeeMatch.map((emp) => emp.employee_id);
      if (employeeIds.length > 0) {
        query.requestor_id = { $in: employeeIds };
      } else {
        return res
          .status(404)
          .json({ success: false, message: "No employee found." });
      }
    }

    // Filter by Date Range (raised_on)
    if (filterStartDate || filterEndDate) {
      query.raised_on = {};
      if (filterStartDate) {
        query.raised_on.$gte = new Date(filterStartDate);
      }
      if (filterEndDate) {
        const end = endDate ? new Date(endDate) : new Date(filterEndDate);
        if (endDate) {
          end.setDate(end.getDate() + 1); // Only for external endDate query param
          query.raised_on.$lt = end;
        } else {
          query.raised_on.$lte = end; // Use auto-calculated end time
        }
      }
    }

    // Filter by Status
    if (status) {
      const lowerStatus = status.toLowerCase();
      if (lowerStatus === "pending") {
        query.completed_or_not = false;
      } else if (lowerStatus === "approved") {
        query.completed_or_not = true;
        query.isApproved = true;
      } else if (lowerStatus === "rejected") {
        query.completed_or_not = true;
        query.isApproved = false;
      }
    }

    // --- 2. FETCH DATA ---
    const data = await Request.find(query).sort({ raised_on: -1 }).lean();

    if (!data || data.length === 0) {
      return res.status(404).json({
        message: "No requests found for the given filters.",
        success: false,
      });
    }

    // --- 3. DATA MAPPING AND FORMATTING FOR EXCEL (Adapted for CompOff) ---
    const formattedData = data.map((doc) => {
      // Find the last action taken (for status and remarks)
      const actionData =
        doc.accepted_array.length > 0
          ? doc.accepted_array[doc.accepted_array.length - 1]
          : doc.rejected_array.length > 0
            ? doc.rejected_array[doc.rejected_array.length - 1]
            : {};

      // Determine Approver Name (Current for Pending, Final for Completed)
      let approverName;
      if (doc.completed_or_not) {
        approverName = actionData.approver_name; // Use the person who actioned it
      } else {
        // Use the person currently responsible for pending items
        const currentApprover = doc.list_of_approvers.find(
          (app) => app.employee_id === doc.current_approver_id,
        );
        approverName = currentApprover
          ? currentApprover.name
          : "Pending Assignment";
      }

      // Extract CompOff details
      const compOffDates =
        doc.compOffData
          ?.map(
            (d) =>
              `${new Date(d.date).toISOString().split("T")[0]} (${
                d.dayValue || "N/A"
              } days)`,
          )
          .join(", ") || "N/A";

      // Calculate total days
      const totalDays =
        doc.number_of_days ||
        doc.compOffData?.reduce((sum, d) => sum + (d.dayValue || 0), 0) ||
        0;

      return {
        requestor_id: doc.requestor_id,
        requestor_name: doc.requestor_name,
        raised_on: doc.raised_on
          ? doc.raised_on.toISOString().split("T")[0]
          : "N/A",
        compOff_dates: compOffDates, // New CompOff specific field
        number_of_days: totalDays,
        approver_name: approverName,
        requestor_email: doc.requestor_email,
        requestStatus:
          doc.isApproved === true
            ? "Approved"
            : doc.isApproved === false
              ? "Rejected"
              : "Pending",
        requestType: doc.request_type,
        reason: doc.reason,
        action_date: actionData.action_date
          ? actionData.action_date.toISOString().split("T")[0]
          : "N/A",
        remarks: actionData.remarks,
      };
    });

    // --- 4. EXCEL GENERATION ---
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("CompOff Requests Report");

    // Define columns adapted for CompOff data
    worksheet.columns = [
      { header: "Employee ID", key: "requestor_id", width: 15 },
      { header: "Employee Name", key: "requestor_name", width: 20 },
      { header: "Request Type", key: "requestType", width: 15 },
      {
        header: "Overtime/CompOff Dates (Days)",
        key: "compOff_dates",
        width: 50,
      },
      { header: "Total Days", key: "number_of_days", width: 15 },
      { header: "Applied On", key: "raised_on", width: 20 },
      { header: "Current/Final Approver", key: "approver_name", width: 20 },
      { header: "Status", key: "requestStatus", width: 15 },
      { header: "Reason", key: "reason", width: 25 },
      { header: "Action Date", key: "action_date", width: 20 },
      { header: "Remarks", key: "remarks", width: 25 },
    ];

    worksheet.addRows(formattedData);
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true };
    });

    // --- 5. DOWNLOAD RESPONSE ---
    const fileName = `CompOff_Requests_Report_${Date.now()}.xlsx`;
    // Ensure path logic is correct for your environment
    const filePath = path.join(__dirname, "..", "public", "uploads", fileName);

    await workbook.xlsx.writeFile(filePath);

    res.download(filePath, fileName, (err) => {
      if (err) {
        console.error("Error downloading file:", err);
        // Try to delete the file even on error
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        res.status(500).send("Error downloading file");
      } else {
        console.log("File downloaded successfully");
        // Cleanup: Delete the local file after successful download
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      }
    });
  } catch (error) {
    console.error("Error generating CompOff Excel file:", error);
    res
      .status(500)
      .json({ message: "Error generating Excel file", error: error.message });
  }
};
module.exports.getRequestDetails = async (req, res, next) => {
  try {
    const { id } = req.params;

    const decrypt_id = await decrypt(id);
    // console.log(decrypt_id);

    const obj_id = decrypt_id.split("_");
    // console.log(obj_id);

    const request = await Request.findById(obj_id[0]);
    // console.log(request);

    const accepted_array = request.accepted_array;
    const rejected_array = request.rejected_array;

    // adding data about status at every level
    const status_at_all_levels = [];

    // first pushing all approved entries
    for (let element of accepted_array) {
      status_at_all_levels.push(element);
    }

    // at last pushing rejected entry if any
    for (let element of rejected_array) {
      status_at_all_levels.push(element);
    }

    res.status(200).json({
      data: { request, status_at_all_levels: status_at_all_levels },
      success: true,
    });
  } catch (error) {
    console.error("Error fetching request", error);
    res
      .status(500)
      .json({ message: "Error fetching request", error: error.message });
  }
};

module.exports.getAllRequestedByMe = async (req, res, next) => {
  try {
    const employee_id = req.cookies.employee_id;
    const company_code = req.cookies.companyCode;

    console.log("called fun", employee_id);

    const data = await Request.find({ requestor_id: employee_id });
    // console.log(data);

    res.status(200).json({
      data: data,
      success: true,
      message: "Data fetched successfully",
    });
  } catch (error) {
    console.error("Error fetching requests", error);
    res
      .status(500)
      .json({ message: "Error fetching requests", error: error.message });
  }
};

// module.exports.getAllRequestedToMe = async (req, res) => {
//   try {
//     // Extract employee_id from cookies
//     const employee_id = req.cookies.employee_id;
//     // console.log("Employee ID from cookies:", employee_id);

//     // Check if employee_id is available
//     if (!employee_id) {
//       return res.status(400).json({
//         success: false,
//         message: "Employee ID is required in cookies.",
//       });
//     }

//     // Fetch requests where the user is the first approver
//     const requests = await Request.find({
//       "list_of_approvers.0.employee_id": employee_id, // Match first element's employee_id
//     });
//     console.log("requests??????", requests);

//     if (!requests || requests.length === 0) {
//       return res.status(404).json({
//         success: true,
//         message: "No requests found for this user.",
//         data: [],
//       });
//     }

//     // Assuming you have a `Company` model that contains the `employees` array
//     const company = await Company.findOne(); // Adjust this query based on your database structure

//     if (!company || !company.employees || company.employees.length === 0) {
//       return res.status(404).json({
//         success: false,
//         message: "Employees data not found.",
//       });
//     }

//     // Enrich each request with `requestor_name`
//     const enrichedRequests = requests.map((request) => {
//       const requestor_employee_id = request.requestor_id;
//       // const employee = company.employees.find(
//       //   (employee) => employee.employee_id === requestor_employee_id
//       // );
//     const employee = Employee.findOne({ employee_id: requestor_employee_id });

//       // console.log("employee /////" ,employee);

//       return {
//         ...request._doc, // Include existing request fields
//         requestor_name: employee ? employee.employee_details.name : "Unknown", // Add requestor name or default to "Unknown"
//       };
//     });

//     // console.log("Requests assigned to user:", enrichedRequests);

//     // Return the enriched requests as a JSON response
//     return res.status(200).json({
//       success: true,
//       message: "Requests fetched successfully.",
//       data: enrichedRequests,
//     });
//   } catch (error) {
//     console.error("Error fetching requests:", error);
//     return res.status(500).json({
//       success: false,
//       message: "Error fetching requests.",
//       error: error.message,
//     });
//   }
// };

module.exports.getAllRequestedToMe = async (req, res) => {
  try {
    const employee_id = req.cookies.employee_id;

    if (!employee_id) {
      return res.status(400).json({
        success: false,
        message: "Employee ID is required in cookies.",
      });
    }

    // Fetch requests where the user is the first approver
    const requests = await Request.find({
      "list_of_approvers.0.employee_id": employee_id,
    });

    if (!requests.length) {
      return res.status(200).json({
        success: true,
        message: "No requests found for this user.",
        data: [],
      });
    }

    // Collect all requestor IDs to fetch employee details in batch
    const requestorIds = requests.map((r) => r.requestor_id);

    // Fetch employee details from Employee collection
    const employees = await Employee.find({
      employee_id: { $in: requestorIds },
    });

    // Create a lookup map for faster access
    const employeeMap = {};
    employees.forEach((emp) => {
      employeeMap[emp.employee_id] = emp;
    });

    // Enrich requests with requestor name and email
    const enrichedRequests = requests.map((request) => {
      const requestor = employeeMap[request.requestor_id];

      return {
        ...request._doc,
        requestor_name:
          requestor?.employee_details?.name ||
          request.requestor_name ||
          "Unknown",
        requestor_email:
          requestor?.employee_details?.email ||
          request.requestor_email ||
          "Unknown",
      };
    });

    return res.status(200).json({
      success: true,
      message: "Requests fetched successfully.",
      data: enrichedRequests,
    });
  } catch (error) {
    console.error("Error fetching requests:", error);
    return res.status(500).json({
      success: false,
      message: "Error fetching requests.",
      error: error.message,
    });
  }
};
module.exports.getDirectReporteesRequest = async (req, res, next) => {
  try {
    const employee_id = req.cookies.employee_id;

    const data = await Request.find({ current_approver_id: employee_id });
    res.status(200).json({
      data: data,
      success: true,
      message: "Data fetched successfully",
    });
  } catch (error) {
    console.error("Error fetching requests", error);
    res
      .status(500)
      .json({ message: "Error fetching requests", error: error.message });
  }
};

// Send Remainder functionality
module.exports.sendReminders = async () => {
  try {
    // Find all pending requests that are not completed or rejected
    const pendingRequests = await Request.find({ completed_or_not: false });

    // Iterate through each pending request
    for (const request of pendingRequests) {
      const currentReminderCount = request.reminderCount || 0;

      // Check if it's time to escalate to HR
      if (currentReminderCount >= 2) {
        // Fetch HR's email address (you'll need a way to configure this)
        const hrEmail =
          process.env.HR_EMAIL_ADDRESS || "sharmasatyam775@gmail.com";

        // Fetch details for the HR email
        const employeeData = await EmployeeIdToNameMapping.findOne({
          employee_id: request.requestor_id,
        });
        console.log("requestor employee data ", employeeData);
        console.log("request data ", request);

        // Fetch the company details to get the logo URL
        let currentEmployeeCompany;
        if (employeeData && employeeData.companyCode) {
          currentEmployeeCompany = await Company.findOne({
            company_code: employeeData.companyCode,
          });
        }
        // console.log("current employee company ", currentEmployeeCompany);

        // Encrypt the request ID and current level for the approval link
        const encryptId = await encrypt(
          `${request._id.toString()}_${request.current_level}`,
        );
        // Send email to HRS
        await sendMailToUser(
          {
            request_type: `Urgent: No Action on ${request.request_type} Request`,
            subject: `Urgent: No Action on ${request.request_type} Request (Request ID: ${request._id})`,
            requested_by: `${employeeData?.name || "N/A"} (${
              request.requestor_id
            })`,
            requested_to: `${request.list_of_approvers.name} (${request.list_of_approvers.employee_id})`,
            approver_email_id: request.list_of_approvers.email_id,
            request_data: request,
            request_link: `${process.env.CLIENT_URL}/${encryptId}`,
            reciever_email_id: hrEmail,
            message: `No action has been taken on the ${
              request.request_type
            } request (ID: ${request._id}) raised by ${
              employeeData?.name || "N/A"
            } (ID: ${
              request.requestor_id
            }). Two reminders have already been sent to the approver. Please review and take necessary action.`,
            logo_url: currentEmployeeCompany?.logo_url || "",
          },
          "hr_template",
        );
        console.log(
          `Escalated request ${request._id} to HR after ${currentReminderCount} reminders.`,
        );

        // Optionally, update the request to prevent further HR emails
        await Request.updateOne(
          { _id: request._id },
          { reminderCount: currentReminderCount + 1, escalatedToHR: true },
        );
        console.log(`Escalated request ${request._id} to HR.`);
        continue; // Move to the next request
      }

      // Determine the date of the last action
      const lastActionDate =
        request.accepted_array.length > 0
          ? request.accepted_array[request.accepted_array.length - 1]
              .action_date
          : request.raised_on;

      // Calculate the date X days ago based on the reminder_days
      const xDaysAgo = new Date();
      xDaysAgo.setDate(xDaysAgo.getDate() - request.reminder_days);

      // Check if a reminder should be sent
      if (lastActionDate <= xDaysAgo) {
        // Determine the current approver based on the current_level
        const currentApproverIndex = request.current_level - 1; // Adjust to 0-based index
        const currentApprover = request.list_of_approvers[currentApproverIndex];

        console.log("Request ID:", request._id);
        console.log("Current Level:", request.current_level);
        console.log("Current Approver Index:", currentApproverIndex);
        console.log("Current Approver Details:", currentApprover);

        // If a current approver exists at the calculated index
        if (currentApprover) {
          // Determine the request type heading for the email
          let requestTypeHeadingPlaceholder;
          switch (request.request_type) {
            case "Leave":
              requestTypeHeadingPlaceholder = "Leave Request";
              break;
            case "WFH":
              requestTypeHeadingPlaceholder = "WFH Request";
              break;
            case "New Asset":
              requestTypeHeadingPlaceholder = "New Asset Request";
              break;
            case "Asset Repair":
              requestTypeHeadingPlaceholder = "Repair Asset Request";
              break;
            case "HR":
              requestTypeHeadingPlaceholder = "New HR Request";
              break;
            default:
              requestTypeHeadingPlaceholder = `${request.request_type} Request`;
              break;
          }

          // Fetch the name of the employee who raised the request
          const employeeData = await EmployeeIdToNameMapping.findOne({
            employee_id: request.requestor_id,
          });

          // Fetch the company details to get the logo URL
          let currentEmployeeCompany;
          if (employeeData && employeeData.companyCode) {
            currentEmployeeCompany = await Company.findOne({
              companyCode: employeeData.companyCode,
            });
          }
          console.log("current employee company222", currentEmployeeCompany);

          // Encrypt the request ID and current level for the approval link
          const encryptId = await encrypt(
            `${request._id.toString()}_${request.current_level}`,
          );

          // Send the reminder email
          await sendMailToUser(
            {
              request_type: requestTypeHeadingPlaceholder,
              requested_by: `${employeeData?.name || "N/A"} ( ${
                request.requestor_id
              } )`,
              requested_to: `${currentApprover.name} ( ${currentApprover.employee_id} )`,
              approver_email_id: currentApprover.email_id,
              request_data: request,
              request_link: `${process.env.CLIENT_URL}/${encryptId}`,
              reciever_email_id: currentApprover.email_id,
              logo_url: currentEmployeeCompany?.logo_url || "", // Handle potential undefined
            },
            "reminder",
          );
          await Request.updateOne(
            { _id: request._id },
            { $inc: { reminderCount: 1 } },
          );
          console.log(
            `Reminder sent for request ${request._id}. Reminder count: ${
              request.reminderCount + 1
            }`,
          );
          return true;
        } else {
          console.warn(
            `Could not find approver at level ${request.current_level} for request ID: ${request._id}`,
          );
          // Optionally, you might want to handle this scenario further,
          // e.g., escalate the request or mark it for review.
        }
      }
    }
  } catch (error) {
    console.error("Error sending reminders:", error);
    throw new Error("Failed to send reminders: " + error.message);
  }
};

// addded email hr to only once code from line no 03 to 964
// comment this fun     if (currentReminderCount >= 2) {  }  and use thr bwlow code

// if (currentReminderCount >= 2 && !request.escalatedToHR) {
//   const hrEmail = process.env.HR_EMAIL_ADDRESS || "sharmasatyam775@gmail.com";

//   const employeeData = await EmployeeIdToNameMapping.findOne({
//     employee_id: request.requestor_id,
//   });

//   let currentEmployeeCompany;
//   if (employeeData && employeeData.companyCode) {
//     currentEmployeeCompany = await Company.findOne({
//       company_code: employeeData.companyCode,
//     });
//   }

//   const encryptId = await encrypt(
//     `${request._id.toString()}_${request.current_level}`
//   );

//   await sendMailToUser(
//     {
//       request_type: `Urgent: No Action on ${request.request_type} Request`,
//       subject: `Urgent: No Action on ${request.request_type} Request (Request ID: ${request._id})`,
//       requested_by: `${employeeData?.name || "N/A"} (${request.requestor_id})`,
//       requested_to: `${request.list_of_approvers.name} (${request.list_of_approvers.employee_id})`,
//       approver_email_id: request.list_of_approvers.email_id,
//       request_data: request,
//       request_link: `${process.env.CLIENT_URL}/${encryptId}`,
//       reciever_email_id: hrEmail,
//       message: `No action has been taken on the ${request.request_type} request (ID: ${request._id}) raised by ${employeeData?.name || "N/A"} (ID: ${request.requestor_id}). Two reminders have already been sent to the approver. Please review and take necessary action.`,
//       logo_url: currentEmployeeCompany?.logo_url || "",
//     },
//     "hr_template"
//   );

//   console.log(`Escalated request ${request._id} to HR after ${currentReminderCount} reminders.`);

//   // Mark as escalated so it doesn't repeat
//   await Request.updateOne(
//     { _id: request._id },
//     { reminderCount: currentReminderCount + 1, escalatedToHR: true }
//   );

//   continue; // Move to the next request
// }

module.exports.getRequestDetailsByToken = async (req, res) => {
  try {
    const { token } = req.params;

    const decrypted = await decrypt(token);
    const [requestId, level] = decrypted.split("_");

    const request = await Request.findById(requestId);

    if (!request) {
      return res.status(404).json({ message: "Invalid request link" });
    }

    // 🔐 SINGLE-USE CHECK
    if (request.isTokenConsumed) {
      return res.status(403).json({
        message: "This request link has already been used",
      });
    }

    // 🔐 LEVEL CHECK
    if (Number(level) !== request.current_level) {
      return res.status(403).json({
        message: "Approval level mismatch",
      });
    }

    // 🔐 COMPLETED CHECK
    if (request.completed_or_not) {
      return res.status(403).json({
        message: "Request already completed",
      });
    }

    return res.status(200).json({
      success: true,
      data: request,
    });
  } catch (err) {
    return res.status(400).json({
      message: "Invalid or corrupted link",
    });
  }
};
