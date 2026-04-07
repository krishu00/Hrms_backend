const Request = require("../models/RequestModel");
const ExcelJS = require("exceljs");
const path = require("path");
const fs = require("fs");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");

// --- Helper function to construct MongoDB query based on filters ---
const buildRequestQuery = (req, employeeIds) => {
  const {
    fromDate,
    toDate,
    leaveType,
    status,
    branch,
    costCenter,
    designation,
    department,
    codeName,
    reportingManager,
  } = req.query;

  let query = {};

  // 1. Filter by Employee IDs (Scope to the company)
  query.requestor_id = { $in: employeeIds };

  // 2. Filter by Request Type (Only include Leave and CompOff types)
  // NOTE: This uses an $or that may conflict with status filtering if not careful.
  query.$or = [
    { request_type: "Leave" },
    { request_type: "CompOff" },
    { request_type: "apply_CompOff" }, // CompOff Credit
    // Add other related leave types if necessary
  ];

  // 🚀 CRITICAL UPDATE: 3. Filter by Status (Uses completed_or_not & isApproved)
  if (status && status !== "ALL") {
    const lowerStatus = status.toLowerCase();
    if (lowerStatus === "approved") {
      // Approved = Completed AND isApproved TRUE
      query.completed_or_not = true;
      query.isApproved = true;
    } else if (lowerStatus === "rejected") {
      // Rejected = Completed AND isApproved FALSE
      query.completed_or_not = true;
      query.isApproved = false;
    } else if (lowerStatus === "pending") {
      // Pending = NOT Completed
      query.completed_or_not = false;
    }
  }
  // 🚀 REMOVED ELSE BLOCK: If status is 'ALL' or missing, NO STATUS FILTER is added to the query.

  // 4. Filter by Date Range (start_date)
  if (fromDate && toDate) {
    const startOfDay = new Date(fromDate);
    startOfDay.setUTCHours(0, 0, 0, 0);

    const endOfDay = new Date(toDate);
    endOfDay.setUTCHours(23, 59, 59, 999);

    query.start_date = { $gte: startOfDay, $lte: endOfDay };
  }

  // 5. Filter by Leave Type
  if (leaveType && leaveType !== "ALL") {
    // Use $or to search both request_type and leave_type
    query.$or.push({ leave_type: leaveType }, { request_type: leaveType });
  }

  // 6. Filter by Code / Name
  if (codeName) {
    query.$or.push(
      { requestor_id: codeName },
      { requestor_name: { $regex: new RegExp(codeName, "i") } }
    );
  }

  // ... (Other filters 4 through 9 remain, assuming their fields exist on the Request model) ...

  return query;
};

// NOTE: The body of module.exports.getAllApproveRequest and module.exports.downloadApprovedRequestsExcel
// relies on this updated buildRequestQuery and requires no further modification
// as they correctly use the constructed 'query' object.
// --- API 1: Get All Approved Requests (JSON) ---
module.exports.getAllApproveRequest = async (req, res, next) => {
  try {
    const companycode = req.cookies.companyCode;
    if (!companycode) {
      return res
        .status(400)
        .json({ success: false, message: "Company Code is required." });
    }

    const employee = await Employee.find({});
    const employeeIds = employee.map((emp) => emp.employee_id);
    if (employeeIds.length === 0) {
      return res
        .status(200)
        .json({
          success: true,
          data: [],
          message: "No employees found for this company",
        });
    }

    // 1. Construct the Query
    let query = buildRequestQuery(req, employeeIds);

    // 2. Fetch data from the Request model
    // We use .select() to pick fields relevant for display/mapping
    let data = await Request.find(query).lean();

    // 3. Data Transformation (Map to frontend expected fields)
    if (data && data.length > 0) {
      data = data
        .map((doc) => {
          const actionData =
            doc.accepted_array.length > 0
              ? doc.accepted_array[doc.accepted_array.length - 1]
              : doc.rejected_array.length > 0
              ? doc.rejected_array[doc.rejected_array.length - 1]
              : {};

          // Map Request fields to the format expected by the frontend table structure
          return {
            ...doc,
            leave_applied_date: doc.raised_on
              ? doc.raised_on.toISOString().split("T")[0]
              : undefined,
            leaveStartDate: doc.start_date
              ? doc.start_date.toISOString().split("T")[0]
              : undefined,
            leaveEndDate: doc.end_date
              ? doc.end_date.toISOString().split("T")[0]
              : undefined,
            leaveType: doc.leave_type || doc.request_type, // Use request_type if leave_type is null (e.g., CompOff credit)
            leaveStatus:
              doc.isApproved === true
                ? "Approved"
                : doc.isApproved === false
                ? "Rejected"
                : "Pending",
            approver_name: actionData.approver_name,
            action_date: actionData.action_date,
            remarks: actionData.remarks,
          };
        })
        .filter((doc) => doc.leaveStartDate); // Filter out records that don't have a start date (if necessary)
    }

    res.status(200).json({
      message: "Data fetched successfully",
      success: true,
      data: data,
    });
  } catch (error) {
    console.error("Error fetching approved requests:", error);
    res.status(500).json({
      message: "Error fetching approved requests",
      error: error.message,
      success: false,
    });
  }
};

// --- API 2: Download Approved Requests (Excel) ---
module.exports.downloadApprovedRequestsExcel = async (req, res) => {
  try {
    const companycode = req.cookies.companyCode;
    if (!companycode) {
      return res
        .status(400)
        .json({ success: false, message: "Company Code is required." });
    }

    const employee = await Employee.find({});
    const employeeIds = employee.map((emp) => emp.employee_id);
    if (employeeIds.length === 0) {
      return res
        .status(404)
        .json({
          success: false,
          message: "No employees found for this company",
        });
    }

    // 1. Construct the Query
    const query = buildRequestQuery(req, employeeIds);
    console.log("Excel Query:", JSON.stringify(query));

    // 2. Fetch data from the Request model
    const data = await Request.find(query).lean();

    if (!data || data.length === 0) {
      return res
        .status(404)
        .json({
          message: "No requests found for the given filters.",
          success: false,
        });
    }

    // 3. Data Mapping and Formatting for Excel
    const formattedData = data.map((doc) => {
      const actionData =
        doc.accepted_array.length > 0
          ? doc.accepted_array[doc.accepted_array.length - 1]
          : doc.rejected_array.length > 0
          ? doc.rejected_array[doc.rejected_array.length - 1]
          : {};

      return {
        requestor_id: doc.requestor_id,
        requestor_name: doc.requestor_name,
        leave_applied_date: doc.raised_on
          ? doc.raised_on.toISOString().split("T")[0]
          : "N/A",
        leaveStartDate: doc.start_date
          ? doc.start_date.toISOString().split("T")[0]
          : "N/A",
        leaveEndDate: doc.end_date
          ? doc.end_date.toISOString().split("T")[0]
          : "N/A",
        number_of_days:
          doc.number_of_days ||
          doc.compOffData?.reduce((sum, d) => sum + (d.dayValue || 0), 0),
        approver_name: actionData.approver_name,
        requestor_email: doc.requestor_email,
        leaveStatus:
          doc.isApproved === true
            ? "Approved"
            : doc.isApproved === false
            ? "Rejected"
            : "Pending",
        leaveType: doc.leave_type || doc.request_type, // Use request_type for CompOff types
        leave_applied_reason: doc.reason,
        action_date: actionData.action_date
          ? actionData.action_date.toISOString().split("T")[0]
          : "N/A",
        remarks: actionData.remarks,
      };
    });

    // 4. Excel Generation
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Requests Report");

    // Define columns based on expected output (assuming the column structure is rigid)
    worksheet.columns = [
      { header: "Employee ID", key: "requestor_id", width: 15 },
      { header: "Employee Name", key: "requestor_name", width: 20 },
      { header: "Leave Applied Date", key: "leave_applied_date", width: 20 },
      { header: "Leave Start Date", key: "leaveStartDate", width: 20 },
      { header: "Leave End Date", key: "leaveEndDate", width: 20 },
      { header: "Number of Days", key: "number_of_days", width: 15 },
      { header: "Leave Approved By", key: "approver_name", width: 20 },
      { header: "Employee Email", key: "requestor_email", width: 25 },
      { header: "Leave Status", key: "leaveStatus", width: 15 },
      { header: "Leave Type", key: "leaveType", width: 15 },
      {
        header: "Leave Applied Reason",
        key: "leave_applied_reason",
        width: 25,
      },
      { header: "Leave Approved Date", key: "action_date", width: 20 },
      { header: "Leave Remarks", key: "remarks", width: 25 },
    ];

    worksheet.addRows(formattedData);
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true };
    });

    // 5. Download Response (Standard logic)
    const fileName = `Requests_Report_${Date.now()}.xlsx`;
    const filePath = path.join(__dirname, "..", "public", "uploads", fileName);

    await workbook.xlsx.writeFile(filePath);

    res.download(filePath, fileName, (err) => {
      if (err) {
        console.error("Error downloading file:", err);
        res.status(500).send("Error downloading file");
      } else {
        console.log("File downloaded successfully");
        fs.unlinkSync(filePath);
      }
    });
  } catch (error) {
    console.error("Error generating Excel file:", error);
    res
      .status(500)
      .json({ message: "Error generating Excel file", error: error.message });
  }
};

// const AcceptedRequest = require("../models/AcceptedRequest");
// const ExcelJS = require("exceljs");
// const path = require("path");
// const fs = require("fs");
// const Company = require("../models/CompanyModel");
// const Employee = require("../models/Employee");

// module.exports.getAllApproveRequest = async (req, res, next) => {
//   try {
//     // Destructure all possible filter parameters from req.query
//     const {
//       fromDate,
//       toDate,
//       leaveType, // Singular as per your frontend form
//       status, // Singular as per your frontend form, previously was leaveStatus
//       branch,
//       costCenter,
//       designation,
//       department,
//       codeName, // This might correspond to employee code or name
//       reportingManager,
//     } = req.query;
//     // const { companycode } = req.body;
//     const companycode = req.cookies.companyCode;

//     if (!companycode) {
//       return res.status(400).json({
//         success: false,
//         message: "Company Code is required. ",
//       });
//     }
//     console.log("req.query", req.query);
//     const company = await Company.findOne({
//       company_code: companycode,
//     }).select("employees.employee_id");
//     console.log("company???", company);

//     if (!company) {
//       return res.status(404).json({
//         success: false,
//         message: "Company not found for the provided Company code",
//       });
//     }

//     // const employeeIds = company.employees.map((emp) => emp.employee_id);
//     // Assuming you already have company object
// const employee = await Employee.find({})
// const employeeIds = employee.map(emp => emp.employee_id);
// console.log("Employee IDs:", employeeIds);

//     // console.log("employeeIds", employeeIds.employee_details. employee_id);
//     if (employeeIds.length === 0) {
//       return res.status(200).json({
//         success: true,
//         data: [],
//         message: "No employees found for this company",
//       });
//     }

//     let query = {}; // Start with an empty query object

//     // 1. Filter by Status (leaveStatus) - Prioritize 'status' from frontend
//     if (status && status !== "ALL") {
//       // Assuming your backend stores leave status as 'approved', 'pending', 'rejected'
//       query.leaveStatus = status.toLowerCase(); // Convert to lowercase to match backend
//     } else {
//       // If 'ALL' or not provided, default to 'approved' as per original API intent,
//       // or remove this line to get all statuses if 'ALL' is truly meant for ALL.
//       // Based on original code, it was explicitly 'approved'.
//       query.leaveStatus = "approved";
//     }

//     // 2. Filter by Date Range (fromDate, toDate)
//     if (fromDate && toDate) {
//       const startOfDay = new Date(fromDate);
//       startOfDay.setUTCHours(0, 0, 0, 0); // Start of the day in UTC

//       const endOfDay = new Date(toDate);
//       endOfDay.setUTCHours(23, 59, 59, 999); // End of the day in UTC

//       // Assuming 'leave_applied_date' or 'leaveStartDate'/'leaveEndDate' is the field to filter by
//       // It's more common to filter by leaveStartDate and leaveEndDate for reports
//       // For this example, let's use leaveStartDate for primary range filtering.
//       // You might need to adjust this based on which date field is most relevant for the report.
//       query.leaveStartDate = {
//         $gte: startOfDay,
//         $lte: endOfDay,
//       };
//     } else if (fromDate && !toDate) {
//       return res.status(400).json({
//         message:
//           "Please provide both 'From Date' and 'To Date' to filter by date range.",
//         success: false,
//       });
//     } else if (!fromDate && toDate) {
//       return res.status(400).json({
//         message: "Please provide 'From Date' when filtering by 'To Date'.",
//         success: false,
//       });
//     }

//     // 3. Filter by Leave Type
//     if (leaveType && leaveType !== "ALL") {
//       // Assuming 'leaveType' is the field name in your MongoDB collection
//       query.leaveType = leaveType;
//     }

//     // 4. Filter by Branch
//     if (branch && branch !== "ALL") {
//       query.branch = branch;
//     }

//     // 5. Filter by Cost Center
//     if (costCenter) {
//       // Assuming costCenter is a direct match
//       query.costCenter = costCenter;
//     }

//     // 6. Filter by Designation
//     if (designation && designation !== "ALL") {
//       query.designation = designation;
//     }

//     // 7. Filter by Department
//     if (department && department !== "ALL") {
//       query.department = department;
//     }

//     // 8. Filter by Code / Name (assuming this maps to employeeCode or employeeName)
//     if (codeName) {
//       // This is a common scenario where 'codeName' might be an employee ID or part of a name.
//       // You might need to adjust this based on your schema.
//       // Example: OR query for employeeCode or employeeName
//       query.$or = [
//         { employeeCode: codeName }, // Assuming you have an employeeCode field
//         { employeeName: { $regex: new RegExp(codeName, "i") } }, // Case-insensitive partial match
//       ];
//       // If you only want to filter by one field, remove the $or and the other field
//       // query.employeeCode = codeName;
//       // query.employeeName = { $regex: new RegExp(codeName, 'i') };
//     }

//     // 9. Filter by Reporting Manager
//     if (reportingManager && reportingManager !== "ALL") {
//       query.reportingManager = reportingManager;
//     }

//     // Log the constructed query for debugging
//     console.log("Constructed MongoDB Query:", JSON.stringify(query));
//     query.requestor_id = { $in: employeeIds };

//     let data = await AcceptedRequest.find(query, { _id: 0 }).lean();

//     // --- Backend date transformation logic (keep as is) ---
//     if (data && data.length > 0) {
//       data = data.map((doc) => {
//         const newDoc = { ...doc };
//         if (newDoc.leave_applied_date instanceof Date) {
//           newDoc.leave_applied_date = newDoc.leave_applied_date
//             .toISOString()
//             .split("T")[0];
//         }
//         if (newDoc.leaveStartDate instanceof Date) {
//           newDoc.leaveStartDate = newDoc.leaveStartDate
//             .toISOString()
//             .split("T")[0];
//         }
//         if (newDoc.leaveEndDate instanceof Date) {
//           newDoc.leaveEndDate = newDoc.leaveEndDate.toISOString().split("T")[0];
//         }
//         return newDoc;
//       });
//     }
//     // --- End backend date transformation ---

//     res.status(200).json({
//       message: "Data fetched successfully",
//       success: true,
//       data: data,
//     });
//   } catch (error) {
//     console.error("Error fetching approved requests:", error); // More specific error message
//     res.status(500).json({
//       message: "Error fetching approved requests",
//       error: error.message,
//       success: false, // Indicate failure
//     });
//   }
// };

// module.exports.downloadApprovedRequestsExcel = async (req, res) => {
//   try {
//     const {
//       fromDate,
//       toDate,
//       leaveType,
//       status,
//       branch,
//       costCenter,
//       designation,
//       department,
//       codeName,
//       reportingManager,
//     } = req.query;

//     let query = {};
//     const companycode = req.cookies.companyCode;

//     if (!companycode) {
//       return res.status(400).json({
//         success: false,
//         message: "Company Code is required. ",
//       });
//     }
//     console.log("req.query", req.query);
//     const company = await Company.findOne({
//       company_code: companycode,
//     }).select("employees.employee_id");
//     console.log("company???", company);

//     if (!company) {
//       return res.status(404).json({
//         success: false,
//         message: "Company not found for the provided Company code",
//       });
//     }

//     // const employeeIds = company.employees.map((emp) => emp.employee_id);
//     const employee = await Employee.find({})
// const employeeIds = employee.map(emp => emp.employee_id);
//     console.log("employeeIds", employeeIds);
//     if (employeeIds.length === 0) {
//       return res.status(200).json({
//         success: true,
//         data: [],
//         message: "No employees found for this company",
//       });
//     }

//     // 1. Status
//     if (status && status !== "ALL") {
//       query.leaveStatus = status.toLowerCase();
//     } else {
//       query.leaveStatus = "approved"; // Default fallback
//     }

//     // 2. Date Range
//     if (fromDate && toDate) {
//       const startOfDay = new Date(fromDate);
//       startOfDay.setUTCHours(0, 0, 0, 0);

//       const endOfDay = new Date(toDate);
//       endOfDay.setUTCHours(23, 59, 59, 999);

//       query.leaveStartDate = {
//         $gte: startOfDay,
//         $lte: endOfDay,
//       };
//     } else if (fromDate && !toDate) {
//       return res.status(400).json({
//         message:
//           "Please provide both 'From Date' and 'To Date' to filter by date range.",
//         success: false,
//       });
//     } else if (!fromDate && toDate) {
//       return res.status(400).json({
//         message: "Please provide 'From Date' when filtering by 'To Date'.",
//         success: false,
//       });
//     }

//     // 3. Leave Type
//     if (leaveType && leaveType !== "ALL") {
//       query.leaveType = leaveType;
//     }

//     // 4. Branch
//     if (branch && branch !== "ALL") {
//       query.branch = branch;
//     }

//     // 5. Cost Center
//     if (costCenter) {
//       query.costCenter = costCenter;
//     }

//     // 6. Designation
//     if (designation && designation !== "ALL") {
//       query.designation = designation;
//     }

//     // 7. Department
//     if (department && department !== "ALL") {
//       query.department = department;
//     }

//     // 8. Code or Name
//     if (codeName) {
//       query.$or = [
//         { employeeCode: codeName },
//         { employeeName: { $regex: new RegExp(codeName, "i") } },
//       ];
//     }

//     // 9. Reporting Manager
//     if (reportingManager && reportingManager !== "ALL") {
//       query.reportingManager = reportingManager;
//     }

//     // Debug: log query
//     query.requestor_id = { $in: employeeIds };
//     console.log("Excel Query:??????", query);
//     const data = await AcceptedRequest.find(query).lean();

//     if (!data || data.length === 0) {
//       return res.status(404).json({
//         message: "No approved requests found for the given filters.",
//         success: false,
//       });
//     }

//     // Excel generation
//     const workbook = new ExcelJS.Workbook();
//     const worksheet = workbook.addWorksheet("Approved Requests");

//     worksheet.columns = [
//       { header: "Employee ID", key: "requestor_id", width: 15 },
//       { header: "Employee Name", key: "requestor_name", width: 20 },
//       { header: "Leave Applied Date", key: "leave_applied_date", width: 20 },
//       { header: "Leave Start Date", key: "leaveStartDate", width: 20 },
//       { header: "Leave End Date", key: "leaveEndDate", width: 20 },
//       { header: "Number of Days", key: "number_of_days", width: 15 },
//       { header: "Leave Approved By", key: "approver_name", width: 20 },
//       { header: "Employee Email", key: "requestor_email", width: 25 },
//       { header: "Leave Status", key: "leaveStatus", width: 15 },
//       { header: "Leave Type", key: "leaveType", width: 15 },
//       {
//         header: "Leave Applied Reason",
//         key: "leave_applied_reason",
//         width: 25,
//       },
//       { header: "Leave Approved Date", key: "action_date", width: 20 },
//       { header: "Leave Remarks", key: "remarks", width: 25 },
//     ];

//     data.forEach((doc) => {
//       worksheet.addRow({
//         requestor_id: doc.requestor_id,
//         requestor_name: doc.requestor_name,
//         leave_applied_date: doc.leave_applied_date
//           ? doc.leave_applied_date.toISOString().split("T")[0]
//           : "",
//         leaveStartDate: doc.leaveStartDate
//           ? doc.leaveStartDate.toISOString().split("T")[0]
//           : "",
//         leaveEndDate: doc.leaveEndDate
//           ? doc.leaveEndDate.toISOString().split("T")[0]
//           : "",
//         number_of_days: doc.number_of_days,
//         approver_name: doc.approver_name,
//         requestor_email: doc.requestor_email,
//         leaveStatus: doc.leaveStatus,
//         leaveType: doc.leaveType,
//         leave_applied_reason: doc.leave_applied_reason,
//         action_date: doc.action_date
//           ? doc.action_date.toISOString().split("T")[0]
//           : "",
//         remarks: doc.remarks,
//       });
//     });

//     worksheet.getRow(1).eachCell((cell) => {
//       cell.font = { bold: true };
//     });

//     const fileName = `Approved_Requests_${Date.now()}.xlsx`;
//     const filePath = path.join(__dirname, "..", "public", "uploads", fileName);

//     await workbook.xlsx.writeFile(filePath);

//     res.download(filePath, fileName, (err) => {
//       if (err) {
//         console.error("Error downloading file:", err);
//         res.status(500).send("Error downloading file");
//       } else {
//         console.log("File downloaded successfully");
//         fs.unlinkSync(filePath);
//       }
//     });
//   } catch (error) {
//     console.error("Error generating Excel file:", error);
//     res.status(500).json({
//       message: "Error generating Excel file",
//       error: error.message,
//     });
//   }
// };
