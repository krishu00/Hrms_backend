const Payslip = require("../models/PayslipModel");
const Employee = require("../models/Employee");
const Company = require("../models/CompanyModel");
const CompanyPrefix = require("../models/CompanyPrefixModel");
const CTCStructure = require("../models/ctcStructureSchema");
const PayrollHeader = require("../models/PayrollHeader");
const fs = require("fs");
const ExcelJS = require("exceljs");
const path = require("path");
const moment = require("moment");

// module.exports.saveProcessedPayroll = async (req, res) => {
//   try {
//     const { companyCode, month, year, payrollData } = req.body;

//     if (
//       !companyCode ||
//       !month ||
//       !year ||
//       !payrollData ||
//       !Array.isArray(payrollData)
//     ) {
//       return res
//         .status(400)
//         .json({ success: false, message: "Missing required payroll payload." });
//     }

//     // 1. Find Company
//     const company = await Company.findOne({ company_code: companyCode });
//     if (!company) {
//       return res
//         .status(404)
//         .json({ success: false, message: "Company not found." });
//     }

//     // 2. Format Data for Bulk Insert/Upsert
//     const operations = payrollData.map((emp) => {
//       // ⭐ REVERSE CALCULATION: Look for the actual PF deducted
//       const pfComponent = (emp.details || []).find(
//         (c) =>
//           c.name &&
//           (c.name.toLowerCase().includes("pf") ||
//             c.name.toLowerCase().includes("provident")),
//       );

//       // ⭐ Apply strict rounding
//       const actualPFDeducted = Math.round(
//         pfComponent ? Number(pfComponent.calculatedAmount) || 0 : 0,
//       );

//       // Find the effective "PF Wage" based on the deducted amount
//       const pfWage = actualPFDeducted > 0 ? actualPFDeducted / 0.12 : 0;

//       // Calculate strictly based on the actual PF and PF Wage
//       const epf_contri = actualPFDeducted; // Already rounded
//       const eps_contri = Math.round(pfWage * 0.0833); // Enforce integer
//       const diff_contri = epf_contri - eps_contri; // Integer - Integer = Integer

//       const payslipDoc = {
//         company_id: company._id,
//         employeeId: emp.employee_id,

//         financialYear: String(year),
//         payPeriod: String(month),

//         year: Number(year),
//         month: Number(month),

//         employeeName: emp.name,
//         employeeInfo: {
//           name: emp.name,
//         },

//         payrollSummary: {
//           totalDays: emp.totalDays,
//           payableDays: emp.payableDays,
//           workedDays: emp.payableDays,
//           lopDays: emp.totalDays - emp.payableDays,
//         },

//         salaryDetails: emp.details,

//         // ⭐ STRICT ROUNDING: Prevent floating point saves from frontend
//         grossEarnings: Math.round(Number(emp.grossEarnings) || 0),
//         grossDeductions: Math.round(Number(emp.grossDeductions) || 0),
//         netPay: Math.round(Number(emp.netPay) || 0),

//         // ⭐ STRICT ROUNDING: Force backend evaluation over frontend payload
//         seperation_of_pf: {
//           epf_contri_remitted: epf_contri,
//           eps_contri_remitted: eps_contri,
//           epf_eps_diff_remitted: diff_contri,
//         },

//         processingDate: new Date(),
//       };

//       return {
//         updateOne: {
//           filter: {
//             company_id: company._id,
//             employeeId: emp.employee_id,
//             year: year,
//             month: month,
//           },
//           update: { $set: payslipDoc },
//           upsert: true,
//         },
//       };
//     });

//     // 3. Execute Bulk Write
//     const result = await Payslip.bulkWrite(operations);

//     return res.status(200).json({
//       success: true,
//       message: "Payroll saved successfully.",
//       inserted: result.upsertedCount,
//       updated: result.modifiedCount,
//     });
//   } catch (error) {
//     console.error("Error saving payroll:", error);
//     return res.status(500).json({
//       success: false,
//       message: "Internal Server Error",
//       error: error.message,
//     });
//   }
// };
module.exports.saveProcessedPayroll = async (req, res) => {
  try {
    const { companyCode, month, year, payrollData } = req.body;

    if (
      !companyCode ||
      !month ||
      !year ||
      !payrollData ||
      !Array.isArray(payrollData)
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required payroll payload." });
    }

    // 1. Find Company
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    // 🚨 NEW GATEKEEPER: Count ONLY Active Employees
    const activeEmployeeCount = await Employee.countDocuments({
      company_id: company._id,
      "official_details.employee_status": { $in: ["Active", "active"] } // Accounts for both cases in your enum
    });

    if (payrollData.length < activeEmployeeCount) {
      return res.status(400).json({
        success: false,
        message: `Payroll blocked: You are trying to process ${payrollData.length} employees, but there are ${activeEmployeeCount} Active employees. You must freeze attendance for all Active employees before processing.`
      });
    }
    // ⭐ FETCH EMPLOYEES: We need this to check the 'entitled_to_eps' flag during save
    const employeeIds = payrollData.map((emp) => emp.employee_id);
    const employeesList = await Employee.find({
      company_id: company._id,
      employee_id: { $in: employeeIds },
    }).lean();

    const empMap = {};
    employeesList.forEach((e) => {
      empMap[e.employee_id] = e;
    });

    // 2. Format Data for Bulk Insert/Upsert
    const operations = payrollData.map((emp) => {
      const pfComponent = (emp.details || []).find(
        (c) =>
          c.name &&
          (c.name.toLowerCase().includes("pf") ||
            c.name.toLowerCase().includes("provident")),
      );

      const actualPFDeducted = Math.round(
        pfComponent ? Number(pfComponent.calculatedAmount) || 0 : 0,
      );

      const pfWage = actualPFDeducted > 0 ? actualPFDeducted / 0.12 : 0;
      const epf_contri = actualPFDeducted; // Already rounded

      // ⭐ CHECK ENTITLEMENT FLAG
      const employeeObj = empMap[emp.employee_id] || {};
      const isEpsZero = employeeObj.account_details?.entitled_to_eps === true;

      let eps_contri = 0;

      if (!isEpsZero) {
        // Apply 15k cap and calculate 8.33%
        const cappedEPSWage = Math.min(pfWage, 15000);
        eps_contri = Math.round(cappedEPSWage * 0.0833);
      }

      // If EPS is 0, diff_contri will naturally equal the full epf_contri
      const diff_contri = epf_contri - eps_contri;

      const payslipDoc = {
        company_id: company._id,
        employeeId: emp.employee_id,

        financialYear: String(year),
        payPeriod: String(month),

        year: Number(year),
        month: Number(month),

        employeeName: emp.name,
        employeeInfo: {
          name: emp.name,
        },

        payrollSummary: {
          totalDays: emp.totalDays,
          payableDays: emp.payableDays,
          workedDays: emp.payableDays,
          lopDays: emp.totalDays - emp.payableDays,
        },

        salaryDetails: emp.details,

        grossEarnings: Math.round(Number(emp.grossEarnings) || 0),
        grossDeductions: Math.round(Number(emp.grossDeductions) || 0),
        netPay: Math.round(Number(emp.netPay) || 0),

        // Inject perfectly calculated PF splits into the DB
        seperation_of_pf: {
          epf_contri_remitted: epf_contri,
          eps_contri_remitted: eps_contri,
          epf_eps_diff_remitted: diff_contri,
        },

        processingDate: new Date(),
      };

      return {
        updateOne: {
          filter: {
            company_id: company._id,
            employeeId: emp.employee_id,
            year: year,
            month: month,
          },
          update: { $set: payslipDoc },
          upsert: true,
        },
      };
    });

    // 3. Execute Bulk Write
    const result = await Payslip.bulkWrite(operations);

    return res.status(200).json({
      success: true,
      message: "Payroll saved successfully.",
      inserted: result.upsertedCount,
      updated: result.modifiedCount,
    });
  } catch (error) {
    console.error("Error saving payroll:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};
module.exports.getPayrollComparison = async (req, res) => {
  try {
    const { companyCode, month, year } = req.query;

    if (!companyCode || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "Company code, month, and year are required.",
      });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    const currentYear = Number(year);
    const currentMonth = Number(month);

    const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const prevYear = currentMonth === 1 ? currentYear - 1 : currentYear;

    const getMonthSummary = async (targetYear, targetMonth) => {
      const result = await Payslip.aggregate([
        {
          $match: {
            company_id: company._id,
            year: targetYear,
            month: targetMonth,
          },
        },
        {
          $group: {
            _id: null,
            employees: { $sum: 1 },
            earnings: { $sum: "$grossEarnings" },
            deductions: { $sum: "$grossDeductions" },
            netPay: { $sum: "$netPay" },
          },
        },
      ]);

      return result.length > 0
        ? {
            employees: result[0].employees,
            earnings: result[0].earnings,
            deductions: result[0].deductions,
            netPay: result[0].netPay,
          }
        : { employees: 0, earnings: 0, deductions: 0, netPay: 0 };
    };

    const [currentMonthData, previousMonthData] = await Promise.all([
      getMonthSummary(currentYear, currentMonth),
      getMonthSummary(prevYear, prevMonth),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        current: currentMonthData,
        previous: previousMonthData,
      },
    });
  } catch (error) {
    console.error("Error fetching payroll comparison:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports.getIndividualPayslip = async (req, res) => {
  try {
    const employeeId = req.cookies.employee_id || req.cookies.employeeId;
    const companyCode = req.cookies.companyCode;
    const { year, month } = req.query;

    if (!employeeId || !companyCode) {
      return res.status(401).json({
        success: false,
        message:
          "Authentication error: Missing employee ID or company code in cookies.",
      });
    }

    const [company, employee] = await Promise.all([
      Company.findOne({ company_code: companyCode }).select(
        "_id company_name company_address",
      ),
      Employee.findOne({ employee_id: employeeId }).select(
        "employee_id employee_details.name official_details.designation account_details.bank_details.account_number account_details.esi_number account_details.pf_number joining_date",
      ),
    ]);

    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found." });
    }

    const matchQuery = {
      company_id: company._id,
      employeeId: employeeId,
    };

    if (year) matchQuery.year = Number(year);
    if (month) matchQuery.month = Number(month);

    const payslips = await Payslip.find(matchQuery).sort({
      year: -1,
      month: -1,
    });

    if (!payslips || payslips.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No payslips found for this period.",
        data: { payslips: [] },
      });
    }

    return res.status(200).json({
      success: true,
      count: payslips.length,
      data: {
        companyDetails: {
          name: company.company_name,
          address: company.company_address,
        },
        employeeDetails: employee,
        payslips: payslips,
      },
    });
  } catch (error) {
    console.error("Error fetching individual payslip:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const extractComponent = (salaryDetails, keywords) => {
  if (!salaryDetails || !Array.isArray(salaryDetails)) return "";
  for (const comp of salaryDetails) {
    const compName = comp.name.toLowerCase();
    for (const kw of keywords) {
      if (compName.includes(kw.toLowerCase())) {
        return comp.calculatedAmount;
      }
    }
  }
  return "";
};

const PAYROLL_HEADER_ROW = [
  "Sl No.",
  "Code",
  "Name",
  "DOJ",
  "Branch",
  "Designation",
  "Gender",
  "Relieved Date",
  "Cost To Company",
  "Email",
  "Resigned Date",
  "PAN",
  "Mobile No",
  "Personal email",
  "DOB",
  "Employee has ESI",
  "Father name",
  "Job Type",
  "Department",
  "Bank name",
  "Reporting Manager",
  "Passport no",
  "Passport Expiry Date",
  "Employee has PF",
  "PF No",
  "PF Date",
  "EPF Number",
  "ESI No",
  "Bank Ac No",
  "Admin Bank",
  "IFSC Code",
  "Payment Mode",
  "Sec. Reporting Manager",
  "Sec. Reporting Manager EmailID",
  "Spouse name",
  "PF Relationship",
  "Enable ESS",
  "Is Metro",
  "Address 1",
  "Address 2",
  "City",
  "State",
  "Pin",
  "Telephone No",
  "Blood Group",
  "Emergency No",
  "Marital Status",
  "Confirmation Period",
  "Flexible Benifit Plan",
  "Annual VP",
  "Employee UAN",
  "Aadhaar No",
  "Total Days",
  "Emp Worked days",
  "LOP Days",
  "RLOP",
  "BASIC",
  "House Rent Allowance",
  "Conveyance Allowance",
  "Medical Allowance",
  "Special Allowance",
  "Other Reimbursement",
  "Leave Encashment",
  "Shift Allowance",
  "Fuel Allowance",
  "Mobile and Internet Allowance",
  "Books and Periodicals Allowance",
  "Employee Bonus",
  "Flexible Benefits Plan",
  "Total Earnings",
  "Income Tax",
  "Provident Fund",
  "Voluntary PF",
  "NPS EMPLOYER",
  "LoanDed",
  "Total Deductions",
  "NETPAY",
  "Remarks",
];

const getSelectedPayrollHeaders = (headersInput) => {
  if (!headersInput || !Array.isArray(headersInput) || !headersInput.length) {
    return {
      selectedHeaders: PAYROLL_HEADER_ROW,
      invalidHeaders: [],
    };
  }

  const cleanedHeaders = headersInput
    .map((header) => (typeof header === "string" ? header.trim() : ""))
    .filter(Boolean);

  const invalidHeaders = cleanedHeaders.filter(
    (header) => !PAYROLL_HEADER_ROW.includes(header),
  );

  const selectedHeaders = PAYROLL_HEADER_ROW.filter((header) =>
    cleanedHeaders.includes(header),
  );

  return {
    selectedHeaders,
    invalidHeaders,
  };
};

const buildPayrollRowData = (payslip, index, emp) => {
  const official = emp.official_details || {};
  const personal = emp.personal_details || {};
  const account = emp.account_details || {};
  const bank = account.bank_details || {};
  const other = emp.other_details || {};
  const details = emp.employee_details || {};
  const address = emp.current_address || {};

  const salaryComp = payslip.salaryDetails || [];
  const payrollSummary = payslip.payrollSummary || {};
  const totalDays = payrollSummary.totalDays || 0;
  const payableDays =
    payrollSummary.payableDays || payrollSummary.workedDays || 0;
  const LOP = totalDays - payableDays;

  return {
    "Sl No.": index + 1,
    Code: payslip.employeeId,
    Name: payslip.employeeName,
    DOJ: emp.joining_date ? moment(emp.joining_date).format("DD-MM-YYYY") : "",
    Branch: "",
    Designation: official.designation || "",
    Gender: details.gender || "",
    "Relieved Date": "",
    "Cost To Company": "",
    Email: details.email || "",
    "Resigned Date": "",
    PAN: personal.pan || "",
    "Mobile No": details.contact || "",
    "Personal email": personal.personal_email || "",
    DOB: personal.date_of_birth
      ? moment(personal.date_of_birth).format("DD-MM-YYYY")
      : "",
    "Employee has ESI": account.esi_number ? "Yes" : "No",
    "Father name": other.father_name || "",
    "Job Type": emp.employee_type || "",
    Department: official.department || "",
    "Bank name": bank.bank_name || "",
    "Reporting Manager": official.reporting_manager || "",
    "Passport no": other.passport || "",
    "Passport Expiry Date": "",
    "Employee has PF": account.pf_number ? "Yes" : "No",
    "PF No": account.pf_number || "",
    "PF Date": "",
    "EPF Number": account.pf_number || "",
    "ESI No": account.esi_number || "",
    "Bank Ac No": bank.account_number || "",
    "Admin Bank": "",
    "IFSC Code": bank.ifsc_code || "",
    "Payment Mode": "Bank Transfer",
    "Sec. Reporting Manager": "",
    "Sec. Reporting Manager EmailID": "",
    "Spouse name": "",
    "PF Relationship": "",
    "Enable ESS": "",
    "Is Metro": "",
    "Address 1": address.address_line_1 || "",
    "Address 2": address.address_line_2 || "",
    City: address.city || "",
    State: address.state || "",
    Pin: address.pin_code || "",
    "Telephone No": "",
    "Blood Group": other.blood_group || "",
    "Emergency No": "",
    "Marital Status": other.marital_status || "",
    "Confirmation Period": "",
    "Flexible Benifit Plan": "",
    "Annual VP": "",
    "Employee UAN": account.pf_number || "",
    "Aadhaar No": personal.aadharcard || "",
    "Total Days": totalDays,
    "Emp Worked days": payableDays,
    "LOP Days": LOP || 0,
    RLOP: "",
    BASIC: extractComponent(salaryComp, ["Basic", "BASIC"]),
    "House Rent Allowance": extractComponent(salaryComp, ["HRA", "House Rent"]),
    "Conveyance Allowance": extractComponent(salaryComp, ["Conveyance"]),
    "Medical Allowance": extractComponent(salaryComp, ["Medical"]),
    "Special Allowance": extractComponent(salaryComp, ["Special Allowance"]),
    "Other Reimbursement": extractComponent(salaryComp, ["Reimbursement"]),
    "Leave Encashment": extractComponent(salaryComp, ["Encashment"]),
    "Shift Allowance": extractComponent(salaryComp, ["Shift"]),
    "Fuel Allowance": extractComponent(salaryComp, ["Fuel"]),
    "Mobile and Internet Allowance": extractComponent(salaryComp, [
      "Mobile",
      "Internet",
    ]),
    "Books and Periodicals Allowance": extractComponent(salaryComp, [
      "Books",
      "Periodical",
    ]),
    "Employee Bonus": extractComponent(salaryComp, ["Bonus"]),
    "Flexible Benefits Plan": "",
    "Total Earnings": payslip.grossEarnings || 0,
    "Income Tax": extractComponent(salaryComp, ["TDS", "Tax"]),
    "Provident Fund": extractComponent(salaryComp, ["PF", "Provident"]),
    "Voluntary PF": "",
    "NPS EMPLOYER": "",
    LoanDed: extractComponent(salaryComp, ["Loan"]),
    "Total Deductions": payslip.grossDeductions || 0,
    NETPAY: payslip.netPay || 0,
    Remarks: "",
  };
};

module.exports.ListHeaders = async (req, res) => {
  try {
    const { companyCode } = req.query;

    let savedHeaders = [];

    if (companyCode) {
      const company = await Company.findOne({
        company_code: companyCode,
      }).select("_id");

      if (!company) {
        return res.status(404).json({
          success: false,
          message: "Company not found.",
        });
      }

      const payrollHeaderDoc = await PayrollHeader.findOne({
        company_id: company._id,
      }).lean();

      savedHeaders = payrollHeaderDoc?.headers || [];
    }

    return res.status(200).json({
      success: true,
      headers: PAYROLL_HEADER_ROW,
      payrollHeaders: savedHeaders,
    });
  } catch (error) {
    console.error("Error fetching payroll headers:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports.savePayrollHeaders = async (req, res) => {
  try {
    const { companyCode, headers } = req.body;

    if (!companyCode) {
      return res.status(400).json({
        success: false,
        message: "Company code is required.",
      });
    }

    if (!Array.isArray(headers)) {
      return res.status(400).json({
        success: false,
        message: "Headers must be an array.",
      });
    }

    const company = await Company.findOne({ company_code: companyCode }).select(
      "_id",
    );

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found.",
      });
    }

    const { selectedHeaders, invalidHeaders } =
      getSelectedPayrollHeaders(headers);

    if (invalidHeaders.length) {
      return res.status(400).json({
        success: false,
        message: "Some headers are invalid.",
        invalidHeaders,
      });
    }

    await PayrollHeader.findOneAndUpdate(
      { company_id: company._id },
      {
        $set: {
          headers: selectedHeaders,
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      },
    );

    return res.status(200).json({
      success: true,
      message: "Payroll headers saved successfully.",
      payrollHeaders: selectedHeaders,
    });
  } catch (error) {
    console.error("Error saving payroll headers:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports.downloadPayrollExcel = async (req, res) => {
  try {
    const { companyCode, month, year } = req.query;

    if (!companyCode || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "Company code, month, and year are required.",
      });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    const payslips = await Payslip.find({
      company_id: company._id,
      year: Number(year),
      month: Number(month),
    }).lean();

    if (!payslips.length) {
      return res.status(404).json({
        success: false,
        message: "No payroll data found for this period.",
      });
    }

    const employeeIds = payslips.map((p) => p.employeeId);
    const employeesData = await Employee.find({
      company_id: company._id,
      employee_id: { $in: employeeIds },
    }).lean();

    const empMap = {};
    employeesData.forEach((emp) => {
      empMap[emp.employee_id] = emp;
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Salary Register");

    worksheet.addRow([company.company_name || "COMPANY NAME"]);
    worksheet.addRow([
      `Salary Register for the month of : ${moment(`${year}-${month}`, "YYYY-MM").format("MMM-YYYY")}`,
    ]);
    worksheet.addRow([]);

    const payrollHeaderDoc = await PayrollHeader.findOne({
      company_id: company._id,
    }).lean();

    const storedHeaders = payrollHeaderDoc?.headers || [];
    const { selectedHeaders, invalidHeaders } =
      getSelectedPayrollHeaders(storedHeaders);

    if (invalidHeaders.length) {
      return res.status(400).json({
        success: false,
        message: "Some saved payroll headers are invalid.",
        invalidHeaders,
      });
    }

    const excelHeaderRow = worksheet.addRow(selectedHeaders);
    excelHeaderRow.font = { bold: true };

    payslips.forEach((payslip, index) => {
      const emp = empMap[payslip.employeeId] || {};
      const rowDataByHeader = buildPayrollRowData(payslip, index, emp);
      const rowData = selectedHeaders.map((header) => rowDataByHeader[header]);

      worksheet.addRow(rowData);
    });

    worksheet.columns.forEach((column) => {
      column.width = 18;
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=Salary_Report_${month}_${year}.xlsx`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Error downloading Excel:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const normalizeKey = (str) => {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
};

module.exports.downloadPayslipSample = async (req, res) => {
  try {
    const { companyCode } = req.cookies;
    const { year, month } = req.query;

    if (!companyCode) {
      return res
        .status(400)
        .json({ success: false, message: "Company Code cookie missing." });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    let totalDays = 30;
    if (year && month) {
      const dateStr = `${year}-${month}`;
      if (
        moment(dateStr, "YYYY-MM").isValid() ||
        moment(dateStr, "YYYY-MMMM").isValid()
      ) {
        totalDays = moment(dateStr, ["YYYY-MM", "YYYY-MMMM"]).daysInMonth();
      }
    }

    const employees = await Employee.find({ company_id: company._id })
      .select(
        "employee_id employee_details.name official_details.designation joining_date official_details.department account_details.bank_details.account_number account_details.esi_number account_details.pf_number personal_details.pan ",
      )
      .lean();

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Attendance Input");
    const PAYSLIP_EXCEL_HEADERS = [
      {
        header: "Employee Name(Employee ID) ",
        key: "employee_name",
        width: 30,
      },
      { header: "Designation", key: "designation", width: 20 },
      { header: "Date of Joining", key: "date_of_joining", width: 12 },
      { header: "Department", key: "department", width: 10 },
      { header: "Work Location", key: "work_location", width: 15 },
      { header: "PF Number", key: "pan_number", width: 15 },
      { header: "UAN", key: "uan", width: 15 },
      { header: "ESI Number", key: "esi_number", width: 15 },
      { header: "Bank A/C Number", key: "Bank_ac_number", width: 15 },
      { header: "Working Days", key: "working_days", width: 15 },
      { header: "LOP Days", key: "lop_days", width: 12 },
      { header: "Basic Salary", key: "basic_salary", width: 15 },
      { header: "HRA", key: "hra", width: 12 },
      {
        header: "Conyenance Allowance",
        key: "conyenance_allowance",
        width: 15,
      },
      { header: "Medical Allowance", key: "medical_allowance", width: 15 },
      { header: "Special Allowance", key: "special_allowance", width: 18 },
      { header: "Others Earning", key: "others_earning", width: 15 },
      { header: "Bonus Payable", key: "bonus_payable", width: 15 },
      { header: "Employee PF Contribution", key: "employee_pf", width: 15 },
      { header: "Employee ESIC Contribution", key: "esi", width: 15 },
      { header: "TDS", key: "tds", width: 13 },
      { header: "Staff Advance", key: "staff_advance", width: 18 },
      { header: "Loan Deduction", key: "loan_deduction", width: 15 },
      { header: "Loan Earning", key: "loan_earning", width: 15 },
      { header: "Net Pay", key: "net_pay", width: 15 },
    ];

    worksheet.columns = PAYSLIP_EXCEL_HEADERS;

    if (employees && employees.length > 0) {
      employees.forEach((emp) => {
        worksheet.addRow({
          employee_name: `${emp.employee_details?.name || ""} & (${
            emp.employee_id || ""
          })`,
          designation: emp.official_details?.designation || "",
          date_of_joining: emp.joining_date
            ? moment(emp.joining_date).format("DD-MM-YYYY")
            : "",
          department: emp.official_details?.department || "",
          work_location: "",
          pan_number: emp.personal_details?.pan || "",
          uan: emp.account_details?.pf_number || "",
          esi_number: emp.account_details?.esi_number || "",
          Bank_ac_number:
            emp.account_details?.bank_details?.account_number || "",
          working_days: "",
          lop_days: "",
          basic_salary: "",
          hra: "",
          conyenance_allowance: "",
          medical_allowance: "",
          special_allowance: "",
          others_earning: "",
          bonus_payable: "",
          employee_pf: "",
          esi: "",
          tds: "",
          staff_advance: "",
          loan_deduction: "",
          loan_earning: "",
          net_pay: "",
        });
      });
    }

    worksheet.getRow(1).font = { bold: true };

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Attendance_Template_${companyCode}.xlsx"`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Error generating sample:", error);
    res
      .status(500)
      .json({ success: false, message: "Server Error", error: error.message });
  }
};

// module.exports.uploadBulkPayslips = async (req, res) => {
//   const { companyCode } = req.params;
//   const { financialYear, payPeriod } = req.body;
//   const filePath = req.file?.path;

//   if (!filePath || !companyCode || !financialYear || !payPeriod) {
//     if (filePath) fs.unlinkSync(filePath);
//     return res
//       .status(400)
//       .json({ success: false, message: "Missing required data" });
//   }

//   const skippedRows = [];
//   const validPayslips = [];

//   try {
//     const company = await Company.findOne({ company_code: companyCode });
//     if (!company) throw new Error("Company not found");

//     const workbook = new ExcelJS.Workbook();
//     await workbook.xlsx.readFile(filePath);
//     const sheet = workbook.worksheets[0];

//     const headers = {};
//     sheet.getRow(1).eachCell((cell, i) => {
//       headers[normalizeKey(cell.value)] = i;
//     });

//     for (let i = 2; i <= sheet.rowCount; i++) {
//       const row = sheet.getRow(i);

//       try {
//         const empRaw =
//           row.getCell(headers["employeenameemployeeid"]).value || "";
//         const employeeId = empRaw.match(/\((.*?)\)/)?.[1];

//         if (!employeeId) {
//           skippedRows.push({
//             employeeId: "",
//             employeeName: empRaw,
//             payPeriod,
//             reason: "Employee ID missing or invalid format",
//           });
//           continue;
//         }

//         const employee = await Employee.findOne({
//           employee_id: employeeId,
//           company_id: company._id,
//         }).lean();

//         if (!employee) {
//           skippedRows.push({
//             employeeId,
//             employeeName: empRaw,
//             payPeriod,
//             reason: "Employee not found",
//           });
//           continue;
//         }

//         const alreadyExists = await Payslip.findOne({
//           company_id: company._id,
//           employeeId,
//           financialYear,
//           payPeriod,
//         }).lean();

//         if (alreadyExists) {
//           skippedRows.push({
//             employeeId,
//             employeeName: employee.employee_details?.name,
//             payPeriod,
//             reason: "Payslip already exists for this month",
//           });
//           continue;
//         }

//         const workingDays = Number(
//           row.getCell(headers["workingdays"]).value || 0,
//         );
//         const lopDays = Number(row.getCell(headers["lopdays"]).value || 0);

//         if (workingDays <= 0) {
//           skippedRows.push({
//             employeeId,
//             employeeName: employee.employee_details?.name,
//             payPeriod,
//             reason: "Invalid working days",
//           });
//           continue;
//         }

//         const ctc = await CTCStructure.findOne({
//           employee_id: employeeId,
//           valid_from: { $lte: new Date() },
//           $or: [{ valid_to: null }, { valid_to: { $gte: new Date() } }],
//         });

//         if (!ctc) {
//           skippedRows.push({
//             employeeId,
//             employeeName: employee.employee_details?.name,
//             payPeriod,
//             reason: "Active CTC not found",
//           });
//           continue;
//         }

//         const isRestrictedPF =
//           employee.account_details?.restricted_basic_for_pf_calculation ||
//           false;

//         const payableDays = Math.max(0, workingDays - lopDays);

//         const { earningsMap, deductionsMap, netPay, grossPay } =
//           calculateSalaryComponents(
//             ctc.componentBreakup,
//             workingDays,
//             payableDays,
//             isRestrictedPF,
//           );

//         // ⭐ REVERSE CALCULATION APPLIED TO BULK UPLOAD ⭐
//         const actualPFDeducted =
//           deductionsMap.pf ||
//           deductionsMap.employeepf ||
//           deductionsMap.providentfund ||
//           0;
//         const pfWage = actualPFDeducted > 0 ? actualPFDeducted / 0.12 : 0;

//         const epf_contri_remitted = actualPFDeducted;
//         const eps_contri_remitted = Math.round(pfWage * 0.0833);
//         const epf_eps_diff_remitted = epf_contri_remitted - eps_contri_remitted;

//         validPayslips.push({
//           company_id: company._id,
//           employeeId,
//           financialYear,
//           payPeriod,
//           employeeInfo: {
//             name: employee.employee_details.name,
//             designation: employee.official_details.designation,
//             department: employee.official_details.department,
//             dateOfJoining: employee.joining_date,
//             panNumber: employee.personal_details.pan,
//             pfNumber: employee.account_details.pf_number,
//             esiNumber: employee.account_details.esi_number,
//             bankAccountNumber:
//               employee.account_details.bank_details.account_number,
//           },
//           payrollSummary: {
//             workedDays: payableDays,
//             lopDays,
//           },
//           earnings: {
//             basic: earningsMap.basic || 0,
//             hra: earningsMap.hra || 0,
//             conveyanceAllowance: earningsMap.conveyanceallowance || 0,
//             medicalAllowance: earningsMap.medicalallowance || 0,
//             specialAllowance: earningsMap.specialallowance || 0,
//             bonusPayable: earningsMap.bonus || 0,
//             others: earningsMap.others || 0,
//           },
//           deductions: {
//             employeePF: actualPFDeducted,
//             employeeESIC: deductionsMap.esi || 0,
//             tds: deductionsMap.tds || 0,
//             staffAdvance: deductionsMap.staffadvance || 0,
//             loanDeduction: deductionsMap.loan || 0,
//             loanEarning: deductionsMap.loanearning || 0,
//             others: deductionsMap.others || 0,
//           },
//           // Inject the requested PF separation block
//           seperation_of_pf: {
//             epf_contri_remitted,
//             eps_contri_remitted,
//             epf_eps_diff_remitted,
//           },
//           netPay,
//         });
//       } catch (err) {
//         skippedRows.push({
//           employeeId: "",
//           employeeName: "",
//           payPeriod,
//           reason: err.message,
//         });
//       }
//     }

//     if (validPayslips.length) {
//       await Payslip.insertMany(validPayslips, { ordered: false });
//     }

//     fs.unlinkSync(filePath);

//     if (skippedRows.length) {
//       const skipFile = await writeSkippedExcel(skippedRows);
//       return res.download(skipFile, "skipped_payslips.xlsx", () =>
//         fs.unlinkSync(skipFile),
//       );
//     }

//     return res.json({
//       success: true,
//       inserted: validPayslips.length,
//       skipped: skippedRows.length,
//     });
//   } catch (err) {
//     if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
//     return res.status(500).json({ success: false, message: err.message });
//   }
// };
module.exports.uploadBulkPayslips = async (req, res) => {
  const { companyCode } = req.params;
  const { financialYear, payPeriod } = req.body;
  const filePath = req.file?.path;

  if (!filePath || !companyCode || !financialYear || !payPeriod) {
    if (filePath) fs.unlinkSync(filePath);
    return res
      .status(400)
      .json({ success: false, message: "Missing required data" });
  }

  const skippedRows = [];
  const validPayslips = [];

  try {
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) throw new Error("Company not found");

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const sheet = workbook.worksheets[0];

    const headers = {};
    sheet.getRow(1).eachCell((cell, i) => {
      headers[normalizeKey(cell.value)] = i;
    });

    for (let i = 2; i <= sheet.rowCount; i++) {
      const row = sheet.getRow(i);

      try {
        const empRaw =
          row.getCell(headers["employeenameemployeeid"]).value || "";
        const employeeId = empRaw.match(/\((.*?)\)/)?.[1];

        if (!employeeId) {
          skippedRows.push({
            employeeId: "",
            employeeName: empRaw,
            payPeriod,
            reason: "Employee ID missing or invalid format",
          });
          continue;
        }

        const employee = await Employee.findOne({
          employee_id: employeeId,
          company_id: company._id,
        }).lean();

        if (!employee) {
          skippedRows.push({
            employeeId,
            employeeName: empRaw,
            payPeriod,
            reason: "Employee not found",
          });
          continue;
        }

        const alreadyExists = await Payslip.findOne({
          company_id: company._id,
          employeeId,
          financialYear,
          payPeriod,
        }).lean();

        if (alreadyExists) {
          skippedRows.push({
            employeeId,
            employeeName: employee.employee_details?.name,
            payPeriod,
            reason: "Payslip already exists for this month",
          });
          continue;
        }

        const workingDays = Number(
          row.getCell(headers["workingdays"]).value || 0,
        );
        const lopDays = Number(row.getCell(headers["lopdays"]).value || 0);

        if (workingDays <= 0) {
          skippedRows.push({
            employeeId,
            employeeName: employee.employee_details?.name,
            payPeriod,
            reason: "Invalid working days",
          });
          continue;
        }

        const ctc = await CTCStructure.findOne({
          employee_id: employeeId,
          valid_from: { $lte: new Date() },
          $or: [{ valid_to: null }, { valid_to: { $gte: new Date() } }],
        });

        if (!ctc) {
          skippedRows.push({
            employeeId,
            employeeName: employee.employee_details?.name,
            payPeriod,
            reason: "Active CTC not found",
          });
          continue;
        }

        const isRestrictedPF =
          employee.account_details?.restricted_basic_for_pf_calculation ||
          false;

        const payableDays = Math.max(0, workingDays - lopDays);

        const { earningsMap, deductionsMap, netPay, grossPay } =
          calculateSalaryComponents(
            ctc.componentBreakup,
            workingDays,
            payableDays,
            isRestrictedPF,
          );

        // ⭐ REVERSE CALCULATION APPLIED TO BULK UPLOAD ⭐
        const actualPFDeducted = Math.round(
          deductionsMap.pf ||
            deductionsMap.employeepf ||
            deductionsMap.providentfund ||
            0,
        );
        const pfWage = actualPFDeducted > 0 ? actualPFDeducted / 0.12 : 0;

        const epf_contri_remitted = actualPFDeducted;

        // ⭐ NEW: Handle EPS Entitlement Flag
        const isEpsZero = employee.account_details?.entitled_to_eps === true;
        let eps_contri_remitted = 0;

        if (!isEpsZero) {
          // EPS is capped at 15,000 wage legally
          const cappedEPSWage = Math.min(pfWage, 15000);
          eps_contri_remitted = Math.round(cappedEPSWage * 0.0833);
        }

        const epf_eps_diff_remitted = epf_contri_remitted - eps_contri_remitted;

        validPayslips.push({
          company_id: company._id,
          employeeId,
          financialYear,
          payPeriod,
          employeeInfo: {
            name: employee.employee_details.name,
            designation: employee.official_details.designation,
            department: employee.official_details.department,
            dateOfJoining: employee.joining_date,
            panNumber: employee.personal_details.pan,
            pfNumber: employee.account_details.pf_number,
            esiNumber: employee.account_details.esi_number,
            bankAccountNumber:
              employee.account_details.bank_details.account_number,
          },
          payrollSummary: {
            workedDays: payableDays,
            lopDays,
          },
          earnings: {
            basic: earningsMap.basic || 0,
            hra: earningsMap.hra || 0,
            conveyanceAllowance: earningsMap.conveyanceallowance || 0,
            medicalAllowance: earningsMap.medicalallowance || 0,
            specialAllowance: earningsMap.specialallowance || 0,
            bonusPayable: earningsMap.bonus || 0,
            others: earningsMap.others || 0,
          },
          deductions: {
            employeePF: actualPFDeducted,
            employeeESIC: deductionsMap.esi || 0,
            tds: deductionsMap.tds || 0,
            staffAdvance: deductionsMap.staffadvance || 0,
            loanDeduction: deductionsMap.loan || 0,
            loanEarning: deductionsMap.loanearning || 0,
            others: deductionsMap.others || 0,
          },
          seperation_of_pf: {
            epf_contri_remitted,
            eps_contri_remitted,
            epf_eps_diff_remitted,
          },
          netPay: Math.round(netPay),
        });
      } catch (err) {
        skippedRows.push({
          employeeId: "",
          employeeName: "",
          payPeriod,
          reason: err.message,
        });
      }
    }

    if (validPayslips.length) {
      await Payslip.insertMany(validPayslips, { ordered: false });
    }

    fs.unlinkSync(filePath);

    if (skippedRows.length) {
      const skipFile = await writeSkippedExcel(skippedRows);
      return res.download(skipFile, "skipped_payslips.xlsx", () =>
        fs.unlinkSync(skipFile),
      );
    }

    return res.json({
      success: true,
      inserted: validPayslips.length,
      skipped: skippedRows.length,
    });
  } catch (err) {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return res.status(500).json({ success: false, message: err.message });
  }
};
function calculateSalaryComponents(
  components,
  totalDays,
  payableDays,
  isRestrictedPF,
) {
  const earningsMap = {};
  const deductionsMap = {};
  let totalEarnings = 0;
  let totalDeductions = 0;

  const sortedComponents = components.sort((a, b) => {
    if (a.formula === "Flat Amount") return -1;
    return 1;
  });

  const calculatedValues = {};

  for (const item of sortedComponents) {
    let earnedAmount = 0;
    const fixedAmount = item.amount || 0;

    if (item.formula === "Flat Amount" || !item.formula.includes("*")) {
      if (totalDays > 0) {
        const perDay = fixedAmount / totalDays;
        earnedAmount = Math.round(perDay * payableDays);
      }
    } else {
      try {
        let expression = item.formula;
        Object.keys(calculatedValues).forEach((abbr) => {
          const regex = new RegExp(`\\b${abbr}\\b`, "g");
          expression = expression.replace(regex, calculatedValues[abbr]);
        });

        earnedAmount = Math.round(new Function(`return ${expression}`)());
      } catch (e) {
        if (totalDays > 0) {
          earnedAmount = Math.round((fixedAmount / totalDays) * payableDays);
        }
      }
    }

    if (item.abbreviation) {
      calculatedValues[item.abbreviation] = earnedAmount;
    }

    const normName = normalizeKey(item.component);
    // Added 'providentfund' directly to ensure it catches all variations
    const isDeduction = [
      "pf",
      "employeepf",
      "pt",
      "professionaltax",
      "esi",
      "esic",
      "tds",
      "loan",
      "providentfund",
    ].includes(normName);

    if (isDeduction) {
      // PF restriction mathematically enforced during payslip pro-ration
      if (
        isRestrictedPF &&
        (normName.includes("pf") || normName.includes("provident"))
      ) {
        const fixedPF = 1800; // Fixed max amount per month
        const perDayPF = fixedPF / totalDays;
        earnedAmount = Math.round(perDayPF * payableDays);
      }

      deductionsMap[normName] = earnedAmount;
      totalDeductions += earnedAmount;
    } else {
      earningsMap[normName] = earnedAmount;
      totalEarnings += earnedAmount;
    }
  }

  return {
    earningsMap,
    deductionsMap,
    netPay: totalEarnings - totalDeductions,
    grossPay: totalEarnings,
  };
}

module.exports.getUsersPayslips = async (req, res) => {
  try {
    const { companyCode } = req.params;
    const { financialYear, month, search } = req.query;

    if (!financialYear)
      return res
        .status(400)
        .json({ success: false, message: "Financial Year required" });

    const company = await Company.findOne({ company_code: companyCode });
    if (!company)
      return res
        .status(404)
        .json({ success: false, message: "Invalid company" });

    const query = { company_id: company._id, financialYear };
    if (month) query.payPeriod = month;
    if (search) {
      query.$or = [
        { employeeId: { $regex: search, $options: "i" } },
        { "employeeInfo.name": { $regex: search, $options: "i" } },
      ];
    }

    const payslips = await Payslip.find(query).populate("employeeInfo");
    return res
      .status(200)
      .json({ success: true, data: payslips, count: payslips.length });
  } catch (err) {
    return res
      .status(500)
      .json({ success: false, message: "Error", error: err.message });
  }
};

module.exports.getSingleUsersPayslip = async (req, res) => {
  const employeeId = req.cookies.employee_id;
  const companyCode = req.cookies.companyCode;

  const { financialYear } = req.query;

  if (!employeeId || !companyCode) {
    return res.status(401).json({
      success: false,
      message: "Authentication failure: Employee context missing from cookies.",
    });
  }

  try {
    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Invalid Company Code.",
      });
    }
    const companyId = company._id;

    const companyDetails = {
      name: company.company_name,
      address: company.company_address,
    };

    const matchQuery = {
      company_id: companyId,
      employeeId: employeeId,
    };

    if (financialYear) {
      matchQuery.financialYear = financialYear;
    }

    const payslips = await Payslip.aggregate([
      { $match: matchQuery },
      {
        $addFields: {
          payPeriodNumeric: { $toInt: "$payPeriod" },
        },
      },
      {
        $sort: {
          financialYear: -1,
          payPeriodNumeric: 1,
        },
      },
      {
        $project: {
          payPeriodNumeric: 0,
        },
      },
    ]);

    if (!payslips.length) {
      return res.status(404).json({
        success: false,
        message: `No payslips found for employee ${employeeId} in ${
          financialYear || "any year"
        }.`,
      });
    }

    return res.status(200).json({
      success: true,
      count: payslips.length,
      data: {
        company: companyDetails,
        payslips: payslips,
      },
    });
  } catch (err) {
    console.error("Error fetching single user payslip:", err);
    return res.status(500).json({
      success: false,
      message: "Server Error",
      error: err.message,
    });
  }
};

module.exports.downloadPFReport = async (req, res) => {
  try {
    const { companyCode, month, year } = req.query;
    console.log("query", companyCode, month, year);
    if (!companyCode || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "Company code, month, and year are required.",
      });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    const payslips = await Payslip.find({
      company_id: company._id,
      year: Number(year),
      month: Number(month),
    }).lean();

    if (!payslips.length) {
      return res.status(404).json({
        success: false,
        message: "No payroll data found for this period.",
      });
    }

    const employeeIds = payslips.map((p) => p.employeeId);
    const employeesData = await Employee.find({
      company_id: company._id,
      employee_id: { $in: employeeIds },
    }).lean();

    const empMap = {};
    employeesData.forEach((emp) => {
      empMap[emp.employee_id] = emp;
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("ECRSheet_1");

    const headerRow = [
      "UAN",
      "MEMBER NAME",
      "GROSS WAGES",
      "EPF WAGES",
      "EPS WAGES",
      "EDLI WAGES",
      "EPF CONTRI REMITTED",
      "EPS CONTRI REMITTED",
      "EPF EPS DIFF REMITTED",
      "NCP DAYS",
      "REFUND OF ADVANCES",
    ];

    const excelHeaderRow = worksheet.addRow(headerRow);
    excelHeaderRow.font = { bold: true };

    payslips.forEach((payslip) => {
      const emp = empMap[payslip.employeeId] || {};
      const account = emp.account_details || {};

      const pfData = payslip.seperation_of_pf || {};
      const epfContri = Number(pfData.epf_contri_remitted) || 0;

      if (epfContri > 0) {
        // Mathematically reverse the EPF Wage
        const pfWage = Math.round(epfContri / 0.12);

        // Cap the wage for EPS and EDLI limits
        const cappedWage = Math.min(pfWage, 15000);

        // Check the entitlement flag
        const isEpsZero = account.entitled_to_eps === true;
        const epsWage = isEpsZero ? 0 : cappedWage;

        // ⭐ FORCE CORRECTION FOR EXCEL REPORT
        // In case the DB was saved before we added the new logic, force output for Excel report
        let finalEpsContri = Number(pfData.eps_contri_remitted) || 0;
        let finalDiffContri = Number(pfData.epf_eps_diff_remitted) || 0;

        if (isEpsZero) {
          finalEpsContri = 0;
          finalDiffContri = epfContri;
        }

        const totalDays = payslip.payrollSummary?.totalDays || 0;
        const payableDays = payslip.payrollSummary?.payableDays || 0;
        const lopDays = totalDays - payableDays;

        const rowData = [
          account.pf_number || "",
          payslip.employeeName || "",
          payslip.grossEarnings || 0,
          pfWage, // EPF WAGES
          epsWage, // EPS WAGES (0 if entitled_to_eps is true)
          cappedWage, // EDLI WAGES (Stays capped at 15000)
          epfContri,
          finalEpsContri, // ⭐ EPS CONTRI REMITTED (0 if true)
          finalDiffContri, // ⭐ EPF EPS DIFF REMITTED (Full PF if true)
          lopDays,
          0,
        ];

        worksheet.addRow(rowData);
      }
    });

    worksheet.columns.forEach((column) => {
      column.width = 20;
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=PF_Report_${month}_${year}.xlsx`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Error downloading PF Report:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports.downloadPFReportText = async (req, res) => {
  try {
    const { companyCode, month, year } = req.query;

    if (!companyCode || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "Company code, month, and year are required.",
      });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    const payslips = await Payslip.find({
      company_id: company._id,
      year: Number(year),
      month: Number(month),
    }).lean();

    if (!payslips.length) {
      return res.status(404).json({
        success: false,
        message: "No payroll data found for this period.",
      });
    }

    const employeeIds = payslips.map((p) => p.employeeId);
    const employeesData = await Employee.find({
      company_id: company._id,
      employee_id: { $in: employeeIds },
    }).lean();

    const empMap = {};
    employeesData.forEach((emp) => {
      empMap[emp.employee_id] = emp;
    });

    let textContent = "";

    payslips.forEach((payslip) => {
      const emp = empMap[payslip.employeeId] || {};
      const account = emp.account_details || {};

      const pfData = payslip.seperation_of_pf || {};
      const epfContri = Number(pfData.epf_contri_remitted) || 0;

      if (epfContri > 0) {
        const pfWage = Math.round(epfContri / 0.12);

        const cappedWage = Math.min(pfWage, 15000);
        const isEpsZero = account.entitled_to_eps === true;
        const epsWage = isEpsZero ? 0 : cappedWage;

        let finalEpsContri = Number(pfData.eps_contri_remitted) || 0;
        let finalDiffContri = Number(pfData.epf_eps_diff_remitted) || 0;

        if (isEpsZero) {
          finalEpsContri = 0;
          finalDiffContri = epfContri;
        }

        const totalDays = payslip.payrollSummary?.totalDays || 0;
        const payableDays = payslip.payrollSummary?.payableDays || 0;
        const lopDays = totalDays - payableDays;

        const rowData = [
          account.pf_number || "",
          payslip.employeeName || "",
          payslip.grossEarnings || 0,
          pfWage,
          epsWage,
          cappedWage,
          epfContri,
          finalEpsContri,
          finalDiffContri,
          lopDays,
          0,
        ];

        // Join the row with #~# and add a Windows-style line break
        textContent += rowData.join("#~#") + "\r\n";
      }
    });

    // Send as a downloadable plain text file
    res.setHeader("Content-Type", "text/plain");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=ECR_Report_${month}_${year}.txt`,
    );

    return res.send(textContent);
  } catch (error) {
    console.error("Error downloading PF TXT Report:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports.downloadESICReport = async (req, res) => {
  try {
    const { companyCode, month, year } = req.query;

    if (!companyCode || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "Company code, month, and year are required.",
      });
    }

    // 1. Fetch Company
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    // 2. Fetch Payslips for the requested period
    const payslips = await Payslip.find({
      company_id: company._id,
      year: Number(year),
      month: Number(month),
    }).lean();

    if (!payslips.length) {
      return res.status(404).json({
        success: false,
        message: "No payroll data found for this period.",
      });
    }

    // 3. Fetch full Employee Data to get ESI Number & Entitlement flags
    const employeeIds = payslips.map((p) => p.employeeId);
    const employeesData = await Employee.find({
      company_id: company._id,
      employee_id: { $in: employeeIds },
    }).lean();

    const empMap = {};
    employeesData.forEach((emp) => {
      empMap[emp.employee_id] = emp;
    });

    // 4. Create Excel Workbook
    const workbook = new ExcelJS.Workbook();

    // ESI Portal expects the data sheet to be the first one
    const worksheet = workbook.addWorksheet("ESIC_Upload");

    // 5. Define Exact ESIC Government Headers
    const headerRow = [
      "IP Number",
      "IP Name",
      "No of Days for which wages paid/payable during the month",
      "Total Monthly Wages",
      "Reason Code for Zero working days(numeric only; provide 0 for all other reasons- Click on the link for reference)",
      "Last Working Day",
    ];

    worksheet.addRow(headerRow);

    // 6. Map Data to Rows
    payslips.forEach((payslip) => {
      const emp = empMap[payslip.employeeId] || {};
      const account = emp.account_details || {};

      // Look for ESI component to check deductions
      const esiComponent = (payslip.salaryDetails || []).find(
        (c) =>
          c.name &&
          (c.name.toLowerCase().includes("esi") ||
            c.name.toLowerCase().includes("esic")),
      );

      const esiDeducted = Math.round(
        esiComponent ? Number(esiComponent.calculatedAmount) || 0 : 0,
      );

      // ⭐ THE FIX: Employee must have an ESI Number AND 'entitled_to_eps' MUST be true
      if (account.esi_number && account.entitled_to_eps === true) {
        const payableDays = payslip.payrollSummary?.payableDays || 0;

        // If payable days is 0, ESIC expects a reason code. Standard is "1" (Leave), otherwise "0".
        const reasonCode = payableDays === 0 ? "1" : "0";

        const rowData = [
          account.esi_number || "", // IP Number (10 digits)
          payslip.employeeName || "", // IP Name
          payableDays, // No of Days
          Math.round(Number(payslip.grossEarnings) || 0), // Total Monthly Wages
          reasonCode, // Reason Code
          "", // Last Working Day
        ];

        worksheet.addRow(rowData);
      }
    });

    // Auto-adjust column widths for better readability
    worksheet.columns.forEach((column, index) => {
      if (index === 4)
        column.width = 50; // Reason code column needs more space
      else column.width = 25;
    });

    // 7. Add the Fixed Instructions Sheet required by Government rules
    const instructionsSheet = workbook.addWorksheet("Instructions");
    instructionsSheet.addRow([
      "Instructions for filling the ESIC Monthly Contribution Form",
    ]);
    instructionsSheet.addRow(["1. IP Number must be exactly 10 digits."]);
    instructionsSheet.addRow([
      "2. IP Name should match the ESI portal database.",
    ]);
    instructionsSheet.addRow([
      "3. Wages should be rounded off to the nearest rupee.",
    ]);
    instructionsSheet.addRow([
      "4. Do not change the headers in the first sheet.",
    ]);
    instructionsSheet.addRow([
      "5. Reason Code for 0 working days: 1-Leave, 2-Strike, 3-Layoff, 4-Retrenchment, 5-Suspension, 6-Out of Coverage.",
    ]);

    // Style Instructions Sheet
    instructionsSheet.getRow(1).font = { bold: true, size: 14 };

    // 8. Stream output to Client
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=ESIC_Report_${month}_${year}.xlsx`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Error downloading ESIC Report:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

module.exports.downloadBankStatementExcel = async (req, res) => {
  try {
    const { companyCode, month, year } = req.query;

    if (!companyCode || !month || !year) {
      return res.status(400).json({
        success: false,
        message: "Company code, month, and year are required.",
      });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    const payslips = await Payslip.find({
      company_id: company._id,
      year: Number(year),
      month: Number(month),
      netPay: { $gt: 0 },
    }).lean();

    if (!payslips.length) {
      return res.status(404).json({
        success: false,
        message:
          "No payroll data found for this period to generate a bank statement.",
      });
    }

    const employeeIds = payslips.map((p) => p.employeeId);
    const employeesData = await Employee.find({
      company_id: company._id,
      employee_id: { $in: employeeIds },
    })
      .select("employee_id employee_details.name account_details.bank_details")
      .lean();

    const empMap = {};
    employeesData.forEach((emp) => {
      empMap[emp.employee_id] = emp;
    });

    const workbook = new ExcelJS.Workbook();
    // Some banking portals are strict about the sheet name too
    const worksheet = workbook.addWorksheet("Sheet1");

    // EXACT Headers from your uploaded VNGExpFeb26.xls file
    const headerRow = [
      "Debit Ac No",
      "Beneficiary Ac No",
      "Beneficiary Name",
      "Amt",
      "Pay Mod",
      "Date",
      "IFSC",
      "Payable Location",
      "Print Location",
      "Bene Mobile No.",
      "Bene Email ID",
      "Bene add1",
      "Bene add2",
      "Bene add3",
      "Bene add4",
      "Add Details 1",
      "Add Details 2",
      "Add Details 3",
      "Add Details 4",
      "Add Details 5",
      "Remarks",
      "Credit naration ", // Notice the trailing space here as required by the bank format
    ];

    const excelHeaderRow = worksheet.addRow(headerRow);
    excelHeaderRow.font = { bold: true };

    // Fill data precisely into the mapped columns
    payslips.forEach((payslip) => {
      const emp = empMap[payslip.employeeId] || {};
      const bankDetails = emp.account_details?.bank_details || {};

      const rowData = [
        "", // 1. Debit Ac No (Bank will usually auto-detect or you can hardcode your company acct here)
        bankDetails.account_number || "", // 2. Beneficiary Ac No
        payslip.employeeName || emp.employee_details?.name || "", // 3. Beneficiary Name
        payslip.netPay || 0, // 4. Amt
        "", // 5. Pay Mod
        "", // 6. Date
        bankDetails.ifsc_code || "", // 7. IFSC
        "", // 8. Payable Location
        "", // 9. Print Location
        "", // 10. Bene Mobile No.
        "", // 11. Bene Email ID
        "", // 12. Bene add1
        "", // 13. Bene add2
        "", // 14. Bene add3
        "", // 15. Bene add4
        "", // 16. Add Details 1
        "", // 17. Add Details 2
        "", // 18. Add Details 3
        "", // 19. Add Details 4
        "", // 20. Add Details 5
        "", // 21. Remarks
        "", // 22. Credit naration
      ];

      worksheet.addRow(rowData);
    });

    // // Auto-adjust specific column widths to match the actual file formatting
    // worksheet.getColumn(1).width = 15; // Debit Ac No
    // worksheet.getColumn(2).width = 20; // Beneficiary Ac No
    // worksheet.getColumn(3).width = 25; // Beneficiary Name
    // worksheet.getColumn(4).width = 12; // Amt
    // worksheet.getColumn(7).width = 15; // IFSC

    // ⭐ Set ALL column widths to 20 exactly as requested
    worksheet.columns.forEach((column) => {
      column.width = 20;
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.ms-excel", // Standard MIME type for banking XLS uploads
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=Bank_Statement_${month}_${year}.xlsx`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Error downloading Bank Statement Excel:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

const writeSkippedExcel = async (skippedRows) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Skipped Payslips");

  ws.columns = [
    { header: "Employee ID", key: "employeeId", width: 20 },
    { header: "Employee Name", key: "employeeName", width: 30 },
    { header: "Pay Period", key: "payPeriod", width: 20 },
    { header: "Reason", key: "reason", width: 60 },
  ];

  skippedRows.forEach((r) => ws.addRow(r));

  const filePath = path.join(__dirname, `skipped_payslips_${Date.now()}.xlsx`);
  await wb.xlsx.writeFile(filePath);
  return filePath;
};
