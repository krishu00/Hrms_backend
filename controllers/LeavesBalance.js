// controllers/LeavesBalance.js
const mongoose = require("mongoose");
const LeavesBalance = require("../models/LeavesBalanceSchema"); // Your new schema
const LeaveType = require("../models/LeavesModel"); // Reference to Leaves model
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const ExcelJS = require("exceljs");
// Helper function (if not already defined)
function getCurrentFinancialYear() {
  const now = new Date();
  const year = now.getFullYear();
  const startYear = now.getMonth() >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  return `${startYear}-${endYear}`;
}

const getLeavesBalance = async (req, res) => {
  try {
    const employeeId = req.query.employeeId || req.cookies.employee_id;
    const companyCode =req.query.companyCode|| req.cookies.companyCode;

    const financialYear = getCurrentCalendarYear(); // ✅ 2027 Number

    if (!employeeId || !companyCode) {
      return res.status(400).json({
        success: false,
        message: "Missing employee ID or company code in cookies.",
      });
    }

    const employee = await Employee.findOne({ employee_id: employeeId });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found in the company data.",
      });
    }

    const gender = employee?.employee_details?.gender?.toLowerCase();

    // ✅ ONLY fetch new structure docs (financialYear must be number)
    const leavesBalance = await LeavesBalance.findOne({
      employeeId,
      $and: [{ financialYear: financialYear }],
      isActive: true,
    }).populate({
      path: "leaveDetails.leaveTypeId",
      model: "Leaves",
      select: "leave_name abbreviation display_name",
    });

    if (!leavesBalance) {
      return res.status(404).json({
        success: false,
        message: "Leaves balance not found for the current year.",
      });
    }

    // ✅ Filter maternity leave for male employees
    if (gender !== "female") {
      leavesBalance.leaveDetails = leavesBalance.leaveDetails.filter(
        (leave) => {
          return (
            leave.leaveTypeId?.leave_name?.toLowerCase() !== "maternity leave"
          );
        }
      );
    }

    return res.status(200).json({ success: true, data: leavesBalance });
  } catch (error) {
    console.error("Error fetching leaves balance:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

const bulkUpdateUsersBalance = async (req, res) => {
  try {
    // 1. Validate Input
    const { updatedBalance } = req.body; // Expecting: [{ employeeId: "DAK-001", "Sick Leave": 1, ... }]
    
    if (!updatedBalance || !Array.isArray(updatedBalance) || updatedBalance.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: "Invalid data. 'updatedBalance' must be a non-empty array." 
      });
    }

    const financialYear = getCurrentCalendarYear(); // Helper to get 2026/2027 etc.
    const resultLog = [];

    // 2. Loop through each user update
    for (const updateObj of updatedBalance) {
      const { employeeId, ...leavesToDeduct } = updateObj;

      if (!employeeId) continue;

      // 3. Find the User's Balance Document
      const balanceDoc = await LeavesBalance.findOne({
        employeeId,
        financialYear: Number(financialYear),
        isActive: true,
      });

      if (!balanceDoc) {
        resultLog.push({ employeeId, status: "Balance Document Not Found" });
        continue; // Skip to next user
      }

      let isModified = false;

      // 4. Iterate through the leaves in the payload (e.g., "Sick Leave": 1)
      for (const [leaveName, deductionAmount] of Object.entries(leavesToDeduct)) {
        const amount = Number(deductionAmount) || 0;
        
        if (amount === 0) continue;

        // A. Search in leaveDetails array (Standard Leaves)
        const leaveIndex = balanceDoc.leaveDetails.findIndex(
          (l) => l.leaveTypeName?.toLowerCase() === leaveName.toLowerCase()
        );

        if (leaveIndex !== -1) {
          // Deduct from Balance
          balanceDoc.leaveDetails[leaveIndex].closingBalance -= amount;
          
          // Optional: Track usage if your schema has a 'used' or 'manual_deducted' field
          if (balanceDoc.leaveDetails[leaveIndex].used !== undefined) {
             balanceDoc.leaveDetails[leaveIndex].used += amount;
          }
          
          isModified = true;
        } 
        
        // B. Handle CompOff specifically (if it exists outside leaveDetails)
        // If your schema stores CompOff inside leaveDetails, the block above handles it.
        // If stored separately (e.g., balanceDoc.compOffBalance), handle it here:
        else if (leaveName.toLowerCase().replace(/\s/g, "") === "compoff") {
           if (balanceDoc.compOffBalance !== undefined) {
             balanceDoc.compOffBalance -= amount;
             isModified = true;
           }
        }
      }

      // 5. Save Changes
      if (isModified) {
        await balanceDoc.save();
        resultLog.push({ employeeId, status: "Updated Successfully" });
      } else {
        resultLog.push({ employeeId, status: "No matching leave types found to update" });
      }
    }

    return res.status(200).json({
      success: true,
      message: "Bulk balance update processed.",
      results: resultLog,
    });

  } catch (error) {
    console.error("Error in bulkUpdateUsersBalance:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

function getCurrentCalendarYear() {
  return new Date().getFullYear(); // "2026"
  // return 2027
}

// const uploadLeaveBalanceExcel = async (req, res) => {
//   try {
//     const { companyCode } = req.body;
//     const excelFile = req.file;

//     if (!companyCode || !excelFile) {
//       return res
//         .status(400)
//         .json({ message: "Company Code and Excel file are required." });
//     }

//     const workbook = new ExcelJS.Workbook();
//     await workbook.xlsx.load(excelFile.buffer);
//     const worksheet = workbook.getWorksheet(1);

//     if (!worksheet)
//       return res.status(400).json({ message: "No worksheet found." });

//     // 1. Map Headers
//     const headers = worksheet
//       .getRow(1)
//       .values.map((h) => String(h || "").trim());
//     const headerMap = {};
//     headers.forEach((header, index) => {
//       if (header) headerMap[header] = index;
//     });

//     const EMPLOYEE_CODE_HEADER = "Code";

//     // 2. Helper: Safe Cell Reader
//     const getSafeValue = (row, columnName) => {
//       const colIndex = headerMap[columnName];
//       if (!colIndex) return 0;
//       const val = row.getCell(colIndex).value;
//       // Handle Excel formulas/objects or strings
//       const num = parseFloat(val && typeof val === "object" ? val.result : val);
//       return isNaN(num) ? 0 : num;
//     };

//     // 3. Identification
//     const balancePrefixes = [
//       "OB",
//       "AV",
//       "Earned",
//       "Encashed",
//       "Including",
//       "Excluding",
//     ];
//     const leaveTypeSuffixes = ["SL", "AL", "ML", "CO", "CL", "PL"];

//     const foundLeaveTypeAbbrs = new Set();
//     headers.forEach((header) => {
//       balancePrefixes.forEach((prefix) => {
//         leaveTypeSuffixes.forEach((suffix) => {
//           if (header === `${prefix} ${suffix}`) foundLeaveTypeAbbrs.add(suffix);
//         });
//       });
//     });

//     // 4. Fetch Leave Types from DB
//     const leaveTypesInDb = await LeaveType.find({});
//     const leaveTypeMap = new Map();
//     leaveTypesInDb.forEach((lt) => {
//       if (lt.abbreviation && lt.leave_name && lt._id) {
//         leaveTypeMap.set(lt.abbreviation.toUpperCase(), {
//           _id: lt._id,
//           name: lt.leave_name,
//         });
//       }
//     });

//     const errors = [];
//     const updatedEmployees = new Set();

//     // 5. Iterate Rows
//     for (let i = 2; i <= worksheet.rowCount; i++) {
//       const row = worksheet.getRow(i);
//       const codeIndex = headerMap[EMPLOYEE_CODE_HEADER];
//       const employeeCodeFromExcel = String(
//         row.getCell(codeIndex).value || ""
//       ).trim();

//       if (!employeeCodeFromExcel) continue;

//       const employeeInCompany = await Employee.findOne({
//         employee_id: employeeCodeFromExcel,
//       });
//       if (!employeeInCompany) {
//         errors.push(`Row ${i}: Employee "${employeeCodeFromExcel}" not found.`);
//         continue;
//       }

//       const actualEmployeeObjectId = employeeInCompany.employee_id;
//       // const financialYear = getCurrentFinancialYear();
//       const financialYear = getCurrentCalendarYear();
//       console.log("finatial year ?????", financialYear);

//       // let employeeBalanceDoc = await LeavesBalance.findOne({
//       //   employeeId: actualEmployeeObjectId,
//       //   financialYear: financialYear,
//       // });

//       // if (!employeeBalanceDoc) {
//       //   employeeBalanceDoc = new LeavesBalance({
//       //     employeeId: actualEmployeeObjectId,
//       //     financialYear: financialYear,
//       //     leaveDetails: [],
//       //   });
//       // }

//       let employeeBalanceDoc = await LeavesBalance.findOne({
//         employeeId: actualEmployeeObjectId,
//         financialYear,
//       });

//       if (!employeeBalanceDoc) {
//         employeeBalanceDoc = new LeavesBalance({
//           employeeId: actualEmployeeObjectId,
//           financialYear,
//           leaveDetails: [],
//         });
//       }
//       // 6. Process Leave Types
//       for (const abbr of foundLeaveTypeAbbrs) {
//         const leaveTypeInfo = leaveTypeMap.get(abbr.toUpperCase());
//         if (!leaveTypeInfo) continue;

//         // Extract Standard Values
//         const ob = getSafeValue(row, `OB ${abbr}`);
//         const earned = getSafeValue(row, `Earned ${abbr}`);
//         const availed = getSafeValue(row, `AV ${abbr}`);
//         const encashed = getSafeValue(row, `Encashed ${abbr}`);

//         // Extract Including/Excluding Values
//         const includingVal = getSafeValue(row, `Including ${abbr}`);
//         const excludingVal = getSafeValue(row, `Excluding ${abbr}`);

//         const closingBalance = ob + earned - availed - encashed;

//         // ---------------------------------------------------------
//         // A. Update Array (leaveDetails) - Standard Fields
//         // ---------------------------------------------------------
//         const leaveDetailData = {
//           leaveTypeId: leaveTypeInfo._id,
//           leaveTypeName: leaveTypeInfo.name,
//           openingBalance: ob,
//           earnedBalance: earned,
//           availedBalance: availed,
//           encashedBalance: encashed,
//           closingBalance: closingBalance,
//         };

//         const existingIndex = employeeBalanceDoc.leaveDetails.findIndex(
//           (detail) =>
//             detail.leaveTypeId && detail.leaveTypeId.equals(leaveTypeInfo._id)
//         );

//         if (existingIndex > -1) {
//           employeeBalanceDoc.leaveDetails[existingIndex] = {
//             ...employeeBalanceDoc.leaveDetails[existingIndex],
//             ...leaveDetailData,
//           };
//         } else {
//           employeeBalanceDoc.leaveDetails.push(leaveDetailData);
//         }

//         // ---------------------------------------------------------
//         // B. Update ROOT LEVEL Fields (Including/Excluding)
//         // ---------------------------------------------------------
//         // This is where we manually map the abbreviation to your specific Schema fields
//         const upperAbbr = abbr.toUpperCase();

//         if (upperAbbr === "SL") {
//           employeeBalanceDoc.balance_including_pending_leaves_SL = includingVal;
//           employeeBalanceDoc.balance_excluding_pending_leaves_SL = excludingVal;
//         } else if (upperAbbr === "AL") {
//           // ⚠️ WATCH OUT: Your schema uses 'Al' (lowercase L) for including
//           // and 'AL' (uppercase L) for excluding. I have matched it exactly here.
//           employeeBalanceDoc.balance_including_pending_leaves_Al = includingVal;
//           employeeBalanceDoc.balance_excluding_pending_leaves_AL = excludingVal;
//         } else if (upperAbbr === "ML") {
//           employeeBalanceDoc.balance_including_pending_leaves_ML = includingVal;
//           employeeBalanceDoc.balance_excluding_pending_leaves_ML = excludingVal;
//         } else if (upperAbbr === "CO") {
//           employeeBalanceDoc.balance_including_pending_leaves_CO = includingVal;
//           employeeBalanceDoc.balance_excluding_pending_leaves_CO = excludingVal;
//         }
//       }

//       // 7. Save
//       employeeBalanceDoc.updatedAt = new Date();
//       try {
//         await employeeBalanceDoc.save();
//         updatedEmployees.add(employeeCodeFromExcel);
//       } catch (dbError) {
//         console.error(dbError);
//         errors.push(`Row ${i}: Save failed for "${employeeCodeFromExcel}".`);
//       }
//     }

//     if (errors.length > 0) {
//       return res.status(206).json({
//         message: `Processed with ${errors.length} errors.`,
//         errors,
//         updatedEmployeesCount: updatedEmployees.size,
//       });
//     }

//     res.status(200).json({
//       message: "Leave balances updated successfully!",
//       updatedEmployeesCount: updatedEmployees.size,
//     });
//   } catch (error) {
//     console.error("Server error:", error);
//     res
//       .status(500)
//       .json({ message: "Internal server error.", error: error.message });
//   }
// };
// --- API to Download Sample Leave Balance Excel (SIMPLIFIED for fixed headers and one sample row) ---
const uploadLeaveBalanceExcel = async (req, res) => {
  try {
    const { companyCode } = req.body;
    const excelFile = req.file;

    if (!companyCode || !excelFile) {
      return res
        .status(400)
        .json({ message: "Company Code and Excel file are required." });
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(excelFile.buffer);
    const worksheet = workbook.getWorksheet(1);

    if (!worksheet)
      return res.status(400).json({ message: "No worksheet found." });

    // 1. Map Headers
    const headers = worksheet
      .getRow(1)
      .values.map((h) => String(h || "").trim());
    const headerMap = {};
    headers.forEach((header, index) => {
      if (header) headerMap[header] = index;
    });

    const EMPLOYEE_CODE_HEADER = "Code";

    // 2. Helpers
    const getSafeValue = (row, columnName) => {
      const colIndex = headerMap[columnName];
      if (!colIndex) return 0;
      const val = row.getCell(colIndex).value;
      const num = parseFloat(val && typeof val === "object" ? val.result : val);
      return isNaN(num) ? 0 : num;
    };

    // 3. Identification
    const balancePrefixes = [
      "OB",
      "AV",
      "Earned",
      "Encashed",
      "Including",
      "Excluding",
    ];
    const leaveTypeSuffixes = ["SL", "AL", "ML", "CO", "CL", "PL"];
    const foundLeaveTypeAbbrs = new Set();

    headers.forEach((header) => {
      balancePrefixes.forEach((prefix) => {
        leaveTypeSuffixes.forEach((suffix) => {
          if (header === `${prefix} ${suffix}`) foundLeaveTypeAbbrs.add(suffix);
        });
      });
    });

    // 4. Leave Types Map
    const leaveTypesInDb = await LeaveType.find({});
    const leaveTypeMap = new Map();
    leaveTypesInDb.forEach((lt) => {
      if (lt.abbreviation && lt.leave_name && lt._id) {
        leaveTypeMap.set(lt.abbreviation.toUpperCase(), {
          _id: lt._id,
          name: lt.leave_name,
        });
      }
    });

    const errors = [];
    const updatedEmployees = new Set();
    const targetFinancialYear = getCurrentCalendarYear(); // 2027

    // 5. Iterate Rows
    for (let i = 2; i <= worksheet.rowCount; i++) {
      const row = worksheet.getRow(i);
      const codeIndex = headerMap[EMPLOYEE_CODE_HEADER];
      const employeeCodeFromExcel = String(
        row.getCell(codeIndex).value || ""
      ).trim();

      if (!employeeCodeFromExcel) continue;

      const employeeInCompany = await Employee.findOne({
        employee_id: employeeCodeFromExcel,
      });
      if (!employeeInCompany) {
        errors.push(`Row ${i}: Employee "${employeeCodeFromExcel}" not found.`);
        continue;
      }

      const actualEmployeeObjectId = employeeInCompany.employee_id;

      // ==========================================================
      // ✅ LOGIC: ALWAYS NEW ENTRY
      // ==========================================================

      // 1. Mark EVERYTHING for this user as Inactive (History)
      //    (This disables 2025, 2026, and any PREVIOUS 2027 uploads)
      await LeavesBalance.updateMany(
        { employeeId: actualEmployeeObjectId },
        { $set: { isActive: false } }
      );

      // 2. Create a BRAND NEW Document (No findOne check)
      const employeeBalanceDoc = new LeavesBalance({
        employeeId: actualEmployeeObjectId,
        financialYear: targetFinancialYear,
        isActive: true, // Only this new one is active
        leaveDetails: [],
        createdAt: new Date(), // Important for sorting history later
      });

      // ==========================================================
      //    (Populate Data Logic)
      // ==========================================================

      for (const abbr of foundLeaveTypeAbbrs) {
        const leaveTypeInfo = leaveTypeMap.get(abbr.toUpperCase());
        if (!leaveTypeInfo) continue;

        const ob = getSafeValue(row, `OB ${abbr}`);
        const earned = getSafeValue(row, `Earned ${abbr}`);
        const availed = getSafeValue(row, `AV ${abbr}`);
        const encashed = getSafeValue(row, `Encashed ${abbr}`);
        const includingVal = getSafeValue(row, `Including ${abbr}`);
        const excludingVal = getSafeValue(row, `Excluding ${abbr}`);
        const closingBalance = ob + earned - availed - encashed;

        const leaveDetailData = {
          leaveTypeId: leaveTypeInfo._id,
          leaveTypeName: leaveTypeInfo.name,
          openingBalance: ob,
          earnedBalance: earned,
          availedBalance: availed,
          encashedBalance: encashed,
          closingBalance: closingBalance,
        };

        employeeBalanceDoc.leaveDetails.push(leaveDetailData);

        // Map root level fields
        const upperAbbr = abbr.toUpperCase();
        if (upperAbbr === "SL") {
          employeeBalanceDoc.balance_including_pending_leaves_SL = includingVal;
          employeeBalanceDoc.balance_excluding_pending_leaves_SL = excludingVal;
        } else if (upperAbbr === "AL") {
          employeeBalanceDoc.balance_including_pending_leaves_Al = includingVal;
          employeeBalanceDoc.balance_excluding_pending_leaves_AL = excludingVal;
        } else if (upperAbbr === "ML") {
          employeeBalanceDoc.balance_including_pending_leaves_ML = includingVal;
          employeeBalanceDoc.balance_excluding_pending_leaves_ML = excludingVal;
        } else if (upperAbbr === "CO") {
          employeeBalanceDoc.balance_including_pending_leaves_CO = includingVal;
          employeeBalanceDoc.balance_excluding_pending_leaves_CO = excludingVal;
        }
      }

      // 7. Save
      try {
        await employeeBalanceDoc.save();
        updatedEmployees.add(employeeCodeFromExcel);
      } catch (dbError) {
        console.error("DB Save Error:", dbError);
        // Specialized error if they forgot to drop the index
        if (dbError.code === 11000) {
          errors.push(
            `Row ${i}: FAILED. You must drop the unique index on {employeeId, financialYear} to allow multiple entries.`
          );
        } else {
          errors.push(`Row ${i}: Save failed. ${dbError.message}`);
        }
      }
    }

    if (errors.length > 0) {
      return res.status(206).json({
        message: `Processed with ${errors.length} errors.`,
        errors,
        updatedEmployeesCount: updatedEmployees.size,
      });
    }

    res.status(200).json({
      message: "New leave balance entries created successfully!",
      updatedEmployeesCount: updatedEmployees.size,
    });
  } catch (error) {
    console.error("Server error:", error);
    res
      .status(500)
      .json({ message: "Internal server error.", error: error.message });
  }
};

const downloadSampleLeaveBalanceExcel = async (req, res) => {
  try {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Leave Balance Report"); // Changed sheet name for clarity

    // Define columns EXACTLY as in your screenshot
    worksheet.columns = [
      { header: "Code", key: "code", width: 15 },
      { header: "Name", key: "name", width: 25 }, // --- CompOff (CO) Columns Added ---
      { header: "OB CO", key: "obCO", width: 10 }, // --- Existing Columns (Adjusted for consistency) ---
      { header: "OB AL", key: "obAnl", width: 10 },
      { header: "OB SL", key: "obSl", width: 10 },
      { header: "OB ML", key: "obML", width: 10 },
      { header: "AV CO", key: "avCO", width: 10 },
      { header: "AV AL", key: "avAnl", width: 10 },
      { header: "AV SL", key: "avSl", width: 10 },
      { header: "AV ML", key: "avML", width: 10 },
      { header: "Earned CO", key: "earnedCO", width: 12 },
      { header: "Earned AL", key: "earnedAnl", width: 12 },
      { header: "Earned SL", key: "earnedSl", width: 12 },
      { header: "Earned ML", key: "earnedML", width: 12 },
      { header: "Encashed CO", key: "encashedCO", width: 12 },
      { header: "Encashed AL", key: "encashedAnl", width: 12 },
      { header: "Encashed SL", key: "encashedSl", width: 12 },
      { header: "Encashed ML", key: "encashedML", width: 12 },
      { header: "CB CO", key: "cbCO", width: 10 }, // Closing Balance
      { header: "CB AL", key: "cbAnl", width: 10 },
      { header: "CB SL", key: "cbSl", width: 10 },
      { header: "CB ML", key: "cbML", width: 10 },
      {
        header: "Balance including pending leaves CO", // Pending CO
        key: "Balance_including_pending_leaves_CO",
        width: 25,
      },
      {
        header: "Balance including pending leaves SL",
        key: "Balance_including_pending_leaves_SL",
        width: 25,
      },
      {
        header: "Balance including pending leaves AL",
        key: "Balance_including_pending_leaves_AL",
        width: 25,
      },
      {
        header: "Balance including pending leaves ML",
        key: "Balance_including_pending_leaves_ML",
        width: 25,
      },
      {
        header: "Balance excluding pending leaves SL",
        key: "Balance_excluding_pending_leaves_SL",
        width: 25,
      },
      {
        header: "Balance excluding pending leaves AL",
        key: "Balance_excluding_pending_leaves_AL",
        width: 25,
      },
      {
        header: "Balance excluding pending leaves ML",
        key: "Balance_excluding_pending_leaves_ML",
        width: 25,
      },
    ];
    // worksheet.columns = [
    //   { header: "Code", key: "code", width: 15 },
    //   { header: "Name", key: "name", width: 25 },
    //   { header: "OB AL", key: "obAnl", width: 10 }, // Assuming OB AL is a typo for OB SL
    //   { header: "OB SL", key: "obSl", width: 10 },
    //   { header: "OB ML", key: "obML", width: 10 },
    //   { header: "AV AL", key: "avAnl", width: 10 }, // Assuming AV AL is a typo for AV SL
    //   { header: "AV SL", key: "avSl", width: 10 },
    //   { header: "AV ML", key: "avML", width: 10 },
    //   { header: "Earned AL", key: "earnedAnl", width: 12 }, // Assuming EARNED AL is a typo for EARNED SL
    //   { header: "Earned SL", key: "earnedSl", width: 12 },
    //   { header: "Earned ML", key: "earnedML", width: 12 },
    //   { header: "Encashed AL", key: "encashedAnl", width: 12 }, // Assuming ENCASHED AL is a typo for ENCASHED SL
    //   { header: "Encashed SL", key: "encashedSl", width: 12 },
    //   { header: "Encashed ML", key: "encashedML", width: 12 },
    //   { header: "CB AL", key: "cbAnl", width: 10 }, // Assuming CB AL is a typo for CB SL
    //   { header: "CB SL", key: "cbSl", width: 10 },
    //   { header: "CB ML", key: "cbML", width: 10 },
    //   {
    //     header: "Balance including pending leaves SL",
    //     key: "Balance_including_pending_leaves_SL",
    //     width: 25,
    //   },
    //   {
    //     header: "Balance including pending leaves AL",
    //     key: "Balance_including_pending_leaves_AL",
    //     width: 25,
    //   },
    //   {
    //     header: "Balance including pending leaves ML",
    //     key: "Balance_including_pending_leaves_ML",
    //     width: 25,
    //   },
    //   {
    //     header: "Balance excluding pending leaves SL",
    //     key: "Balance_excluding_pending_leaves_SL",
    //     width: 25,
    //   },
    //   {
    //     header: "Balance excluding pending leaves AL",
    //     key: "Balance_excluding_pending_leaves_AL",
    //     width: 25,
    //   },
    //   {
    //     header: "Balance excluding pending leaves ML",
    //     key: "Balance_excluding_pending_leaves_ML",
    //     width: 25,
    //   },
    // ];
    // Get the header row by its row number (which is 1)
    const headerRow = worksheet.getRow(1);

    // Apply bold font to each cell in the header row
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
    });

    // Add a single sample data row EXACTLY as in your screenshot
    worksheet.addRow({
      code: "XKL-0585",
      name: "Krishna Sharma",
      // CompOff Sample Data
      obCO: 2,
      avCO: 0.5,
      earnedCO: 1,
      encashedCO: 0,
      cbCO: 2.5,
      obSl: 0,
      obAl: 1.75,
      avSl: 1,
      avAl: 2.5,
      earnedSl: 5,
      earnedAl: 5,
      encashedSl: 0,
      encashedAl: 0,
      cbSl: 4,
      cbAl: 4.25,
      balanceIncl: 4,
      balanceExcl: 4.25, // Assuming this is 4.25 from your screenshot, not 4
      balanceExclPending: 3.75,
    });

    // Set response headers for file download
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=" + "leave_balance_report.xlsx"
    );

    // Write workbook to response stream
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Server error during sample Excel download:", error);
    res.status(500).json({
      message: "Internal server error during sample Excel download.",
      error: error.message,
    });
  }
};

const getAllUsersLeaveBalance = async (req, res) => {
  try {
    const { companyCode } = req.body;
    const financialYear = getCurrentCalendarYear(); // Ensure this returns 2026 (Number)

    if (!companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Company Code is required." });
    }

    // 1. Find the Company ID based on the code
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found for the provided Company Code.",
      });
    }

    // 2. Fetch Employees ONLY for this company
    // We select only the fields we need: employee_id and the name inside details
    const employees = await Employee.find({ company_id: company._id })
      .select("employee_id employee_details.name")
      .lean();

    if (!employees || employees.length === 0) {
      return res.status(200).json({
        success: true,
        data: [],
        message: "No employees found for this company.",
      });
    }

    // 3. Create a Lookup Map for fast name retrieval
    // Format: { "DE-0073": "Krishna Sharma", "DE-0074": "Satyam", ... }
    const employeeIdList = [];
    const employeeNameMap = {};

    employees.forEach((emp) => {
      if (emp.employee_id) {
        employeeIdList.push(emp.employee_id);
        // Safely access the nested name property
        employeeNameMap[emp.employee_id] =
          emp.employee_details?.name || "Unknown";
      }
    });

    // 4. Fetch Leave Balances for these employees
    // .lean() is crucial here! It converts Mongoose documents to plain JS objects,
    // allowing us to add the 'employeeName' property easily.
    const leavesBalances = await LeavesBalance.find({
      financialYear,
      employeeId: { $in: employeeIdList },
      isActive: true,
    })
      .populate({
        path: "leaveDetails.leaveTypeId",
        model: "Leaves",
        select: "leave_name abbreviation display_name",
      })
      .lean();

    if (!leavesBalances || leavesBalances.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Leaves balance not found for the current year.",
      });
    }

    // 5. Merge the Name into the Balance Data
    const finalData = leavesBalances.map((balance) => ({
      ...balance,
      employeeName: employeeNameMap[balance.employeeId] || "Unknown Employee",
    }));

    return res.status(200).json({ success: true, data: finalData });
  } catch (error) {
    console.error("Error fetching leaves balance:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

const downloadAllUsersLeaveBalanceExcel = async (req, res) => {
  try {
    const { companyCode } = req.body;
    // const financialYear = getCurrentFinancialYear();
    const financialYear = getCurrentCalendarYear(); // Ensure this returns 2026 (Number)

    console.log(
      `Working on leave balance for financial year: ${financialYear}`
    );

    if (!companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Company Code is required." });
    }

    // 1. Find the Company ID
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found for the provided Company Code.",
      });
    }

    // 2. Fetch Employees ONLY for this company
    // Select only what we need: ID and Name
    const employees = await Employee.find({ company_id: company._id })
      .select("employee_id employee_details.name")
      .lean();

    if (!employees || employees.length === 0) {
      return res.status(200).json({
        success: true,
        data: [],
        message: "No employees found for this company.",
      });
    }

    // 3. Create the Lookup Map (ID -> Name)
    const employeeIdList = [];
    const employeeNameMap = {};

    employees.forEach((emp) => {
      if (emp.employee_id) {
        employeeIdList.push(emp.employee_id);
        employeeNameMap[emp.employee_id] =
          emp.employee_details?.name || "Unknown";
      }
    });

    // 4. Fetch Leave Balances
    const leavesBalance = await LeavesBalance.find({
      financialYear,
      employeeId: { $in: employeeIdList },
      isActive: true,
    })
      .populate({
        path: "leaveDetails.leaveTypeId",
        model: "Leaves",
        select: "leave_name abbreviation display_name",
      })
      .lean();

    if (!leavesBalance || leavesBalance.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No leave balance data found for the current financial year.",
      });
    }

    // 5. Setup Excel Workbook
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("All User Leave Balance");

    worksheet.columns = [
      { header: "Code", key: "code", width: 15 },
      { header: "Name", key: "name", width: 25 },

      { header: "OB AL", key: "obAL", width: 10 },
      { header: "OB SL", key: "obSL", width: 10 },
      { header: "OB ML", key: "obML", width: 10 },
      { header: "OB CO", key: "obCO", width: 10 },
      { header: "AV AL", key: "avAL", width: 10 },
      { header: "AV SL", key: "avSL", width: 10 },
      { header: "AV ML", key: "avML", width: 10 },
      { header: "AV CO", key: "avCO", width: 10 },

      { header: "Earned AL", key: "earnedAL", width: 12 },
      { header: "Earned SL", key: "earnedSL", width: 12 },
      { header: "Earned ML", key: "earnedML", width: 12 },
      { header: "Earned CO", key: "earnedCO", width: 12 },

      { header: "Encashed AL", key: "encashedAL", width: 12 },
      { header: "Encashed SL", key: "encashedSL", width: 12 },
      { header: "Encashed ML", key: "encashedML", width: 12 },
      { header: "Encashed CO", key: "encashedCO", width: 12 },

      { header: "CB AL", key: "cbAL", width: 10 },
      { header: "CB SL", key: "cbSL", width: 10 },
      { header: "CB ML", key: "cbML", width: 10 },
      { header: "CB CO", key: "cbCO", width: 10 },

      {
        header: "Balance including pending leaves SL",
        key: "balance_incl_pending_SL",
        width: 25,
      },
      {
        header: "Balance including pending leaves AL",
        key: "balance_incl_pending_AL",
        width: 25,
      },
      {
        header: "Balance including pending leaves ML",
        key: "balance_incl_pending_ML",
        width: 25,
      },
      {
        header: "Balance including pending leaves CO",
        key: "balance_incl_pending_CO",
        width: 25,
      },

      {
        header: "Balance excluding pending leaves SL",
        key: "balance_excl_pending_SL",
        width: 25,
      },
      {
        header: "Balance excluding pending leaves AL",
        key: "balance_excl_pending_AL",
        width: 25,
      },
      {
        header: "Balance excluding pending leaves ML",
        key: "balance_excl_pending_ML",
        width: 25,
      },
      {
        header: "Balance excluding pending leaves CO",
        key: "balance_excl_pending_CO",
        width: 25,
      },
    ];

    // Bold Headers
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true };
    });

    // 6. Process Data & Add Rows
    leavesBalance.forEach((userBalance) => {
      // ✅ LOOKUP NAME HERE
      const employeeName = employeeNameMap[userBalance.employeeId] || "N/A";

      const rowData = {
        code: userBalance.employeeId,
        name: employeeName,

        obAL: 0,
        obSL: 0,
        obML: 0,
        obCO: 0,

        avAL: 0,
        avSL: 0,
        avML: 0,
        avCO: 0,

        earnedAL: 0,
        earnedSL: 0,
        earnedML: 0,
        earnedCO: 0,

        encashedAL: 0,
        encashedSL: 0,
        encashedML: 0,
        encashedCO: 0,

        cbAL: 0,
        cbSL: 0,
        cbML: 0,
        cbCO: 0, // ✅

        balance_incl_pending_SL:
          userBalance.balance_including_pending_leaves_SL || 0,
        balance_incl_pending_AL:
          userBalance.balance_including_pending_leaves_Al || 0,
        balance_incl_pending_ML:
          userBalance.balance_including_pending_leaves_ML || 0,
        balance_incl_pending_CO:
          userBalance.balance_including_pending_leaves_CO || 0,

        balance_excl_pending_SL:
          userBalance.balance_excluding_pending_leaves_SL || 0,
        balance_excl_pending_AL:
          userBalance.balance_excluding_pending_leaves_AL || 0,
        balance_excl_pending_ML:
          userBalance.balance_excluding_pending_leaves_ML || 0,
        balance_excl_pending_CO:
          userBalance.balance_excluding_pending_leaves_CO || 0,
      };

      // Map dynamic leave details
      if (userBalance.leaveDetails && Array.isArray(userBalance.leaveDetails)) {
        userBalance.leaveDetails.forEach((detail) => {
          const leaveAbbreviation =
            detail.leaveTypeId?.abbreviation?.toUpperCase();

          if (leaveAbbreviation === "AL") {
            rowData.obAL = detail.openingBalance || 0;
            rowData.avAL = detail.availedBalance || 0;
            rowData.earnedAL = detail.earnedBalance || 0;
            rowData.encashedAL = detail.encashedBalance || 0;
            rowData.cbAL = detail.closingBalance || 0;
          } else if (leaveAbbreviation === "SL") {
            rowData.obSL = detail.openingBalance || 0;
            rowData.avSL = detail.availedBalance || 0;
            rowData.earnedSL = detail.earnedBalance || 0;
            rowData.encashedSL = detail.encashedBalance || 0;
            rowData.cbSL = detail.closingBalance || 0;
          } else if (leaveAbbreviation === "ML") {
            rowData.obML = detail.openingBalance || 0;
            rowData.avML = detail.availedBalance || 0;
            rowData.earnedML = detail.earnedBalance || 0;
            rowData.encashedML = detail.encashedBalance || 0;
            rowData.cbML = detail.closingBalance || 0;
          } else if (
            leaveAbbreviation === "CO" ||
            leaveAbbreviation === "COMPOFF"
          ) {
            rowData.obCO = detail.openingBalance || 0;
            rowData.avCO = detail.availedBalance || 0;
            rowData.earnedCO = detail.earnedBalance || 0;
            rowData.encashedCO = detail.encashedBalance || 0;
            rowData.cbCO = detail.closingBalance || 0;
          }
        });
      }
      worksheet.addRow(rowData);
    });

    // 7. Send Response
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="all_user_leave_balance_${financialYear}.xlsx"`
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Server error during Excel download:", error);
    if (!res.headersSent) {
      res.status(500).json({
        message: "Internal server error during Excel download.",
        error: error.message,
      });
    }
  }
};

module.exports = {
  getLeavesBalance,
  bulkUpdateUsersBalance,
  uploadLeaveBalanceExcel,
  downloadSampleLeaveBalanceExcel,
  getAllUsersLeaveBalance,
  downloadAllUsersLeaveBalanceExcel,
};
