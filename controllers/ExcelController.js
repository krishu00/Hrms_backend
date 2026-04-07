const ExcelJS = require("exceljs");
const path = require("path");
const fs = require("fs");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const CompanyPrefix = require("../models/CompanyPrefixModel");
const EmailToCompanyCodeMapping = require("../models/EmailToCompanyCodeMapping");
const EmployeeIdToNameMapping = require("../models/EmployeeIdToNameMapping");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const ExcelValidation = require("../util/ExcelValidation");
const { sendLoginCredentials } = require("../mail templates/loginCredentials");
const { log } = require("console");
const validator = require("validator");

const WeeklyHolidays = require("../models/WeeklyHolidays");
const HolidayGroup = require("../models/GeneralHolidays");

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadPath = path.join(__dirname, "..", "public", "uploads");
    fs.mkdir(uploadPath, { recursive: true })
      .then(() => cb(null, uploadPath))
      .catch((err) => cb(err));
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});
const upload = multer({ storage: storage });

function formatString(string, character = "_") {
  return string
    .split(" ") // Split by spaces
    .map((word) => word.trim()) // Trim each word
    .filter((word) => word !== "") // Remove empty strings
    .join(character); // Join back into a string
}
// ✅ Helper: Convert any type (Date, number, string) into ISO string
function convertToISO(value) {
  if (!value) return null;

  if (value instanceof Date) {
    return value.toISOString().split("T")[0];
  }

  if (typeof value === "number") {
    // Excel stores dates as serial numbers (days since 1900-01-01)
    const jsDate = new Date(Math.round((value - 25569) * 86400 * 1000));
    return jsDate.toISOString().split("T")[0];
  }

  if (typeof value === "string") {
    const jsDate = new Date(value);
    if (!isNaN(jsDate)) return jsDate.toISOString().split("T")[0];
  }

  return null; // invalid case
}

// ✅ Helper: Safely add values to set
const safeAddToSet = (set, value) => {
  if (value !== undefined && value !== null && value.toString().trim() !== "") {
    set.add(value);
  }
};

const uploadBulk = async (req, res) => {
  try {
    // 1️⃣ Validate file
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });

    const filePath = req.file.path;
    const companyCode = req.params.companyCode;

    if (!companyCode) {
      fs.unlinkSync(filePath);
      return res.status(400).json({ message: "Company code not provided" });
    }

    // 2️⃣ Validate company + prefix
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      fs.unlinkSync(filePath);
      return res.status(404).json({ message: "Company not found" });
    }

    const prefixData = await CompanyPrefix.findOne({
      company_code: companyCode,
    });
    if (!prefixData) {
      fs.unlinkSync(filePath);
      return res.status(404).json({ message: "Company prefix not found" });
    }

    const prefix = prefixData.company_prefix;
    const lastEmployee = await Employee.findOne({
      company_code: companyCode,
    }).sort({ _id: -1 });
    const lastEmpID = lastEmployee
      ? lastEmployee.employee_id
      : `${prefix}-0000`;

    // 3️⃣ Load Excel file
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const worksheet = workbook.worksheets[0];

    if (worksheet.rowCount < 2) {
      fs.unlinkSync(filePath);
      return res.status(400).json({ message: "Blank Excel uploaded" });
    }

    const headers = worksheet
      .getRow(1)
      .values.slice(1)
      .map((h) => String(h).replace("*", "").trim().toLowerCase());

    // 🔹 Existing employees
    // const existingEmployees = await Employee.find({
    //   // company_code: companyCode,
    // });
    const existingEmployees = await Employee.find(
      { company_id: company._id },
      {
        "employee_details.email": 1,
        "employee_details.contact": 1,
        "personal_details.personal_email": 1,
        "personal_details.aadharcard": 1,
        "personal_details.pan": 1,
        "account_details.pf_number": 1,
        "account_details.esi_number": 1,
        "account_details.bank_details.account_number": 1,
        employee_id: 1,
      },
    ).lean();

    const normalizePAN = (val) =>
      val ? String(val).replace(/\s+/g, "").toUpperCase() : "";

    const normalize = (v) =>
      v === undefined || v === null ? "" : String(v).trim().toLowerCase();

    const existing = {
      emails: new Set(
        existingEmployees.map((e) => normalize(e.employee_details?.email)),
      ),

      contacts: new Set(
        existingEmployees.map((e) => normalize(e.employee_details?.contact)),
      ),

      personalEmails: new Set(
        existingEmployees.map((e) =>
          normalize(e.personal_details?.personal_email),
        ),
      ),

      aadhars: new Set(
        existingEmployees.map((e) => normalize(e.personal_details?.aadharcard)),
      ),

      pans: new Set(
        existingEmployees.map((e) => normalizePAN(e.personal_details?.pan)),
      ),

      pfs: new Set(
        existingEmployees.map((e) => normalize(e.account_details?.pf_number)),
      ),

      esis: new Set(
        existingEmployees.map((e) => normalize(e.account_details?.esi_number)),
      ),

      accountNumbers: new Set(
        existingEmployees.map((e) =>
          normalize(e.account_details?.bank_details?.account_number),
        ),
      ),

      empIds: new Set(existingEmployees.map((e) => normalize(e.employee_id))),
    };

    const seen = Object.fromEntries(
      Object.keys(existing).map((key) => [key, new Set()]),
    );
    const skippedRows = [];
    const emailsToSend = [];

    // 🔹 Process rows
    for (let i = 2; i <= worksheet.rowCount; i++) {
      const row = worksheet.getRow(i);
      const rowData = {};

      row.eachCell((cell, index) => {
        const key = headers[index - 1];
        let value;
        if (cell.type === ExcelJS.ValueType.Date) value = cell.value;
        else if (typeof cell.value === "object" && cell.value?.text)
          value = cell.value.text;
        else value = cell.value;
        rowData[key] = value;
      });

      const aadharKeys = [
        "aadharcard",
        "aadhar card",
        "aadhaar",
        "aadhaar card",
      ];
      rowData["aadharcard"] =
        aadharKeys.map((k) => rowData[k]?.toString().trim()).find((v) => v) ||
        "";

      const mandatoryFields = [
        "employee id",
        "company code",
        "employee type",
        "name",
        "gender",
        "contact",
        "email",
        "password",
        "pan",
        "aadharcard",
        "date of birth",
        "marital status",
        "designation",
        "reporting manager",
        "joining date",
        "employee status",
        "account number",
        "ifsc code",
        "weekly off",
        "job roles",
      ];

      const missingFields = mandatoryFields.filter(
        (f) => !rowData[f]?.toString().trim(),
      );
      if (missingFields.length > 0) {
        skippedRows.push({
          row: i,
          reason: `Missing fields: ${missingFields.join(", ")}`,
        });
        continue;
      }

      const normalizeEmpId = (v) =>
        String(v || "")
          .replace(/\s+/g, "")
          .trim()
          .toUpperCase();

      const email = normalize(rowData["email"]);
      const personalEmail = normalize(rowData["personal email"]);
      const contact = normalize(rowData["contact"]);
      const pan = normalizePAN(rowData["pan"]);
      const aadhar = normalize(rowData["aadharcard"]);
      const pf = normalize(rowData["pf number"]);
      const esi = normalize(rowData["esi number"]);
      const empId = normalizeEmpId(rowData["employee id"]);
      const accountNo = normalize(rowData["account number"]);

      const dobStr = convertToISO(rowData["date of birth"]);
      const joiningStr = convertToISO(rowData["joining date"]);
      const dob = dobStr ? new Date(dobStr) : null;
      const joiningDate = joiningStr ? new Date(joiningStr) : null;

      const errors = [];
      if (!validator.isEmail(email)) errors.push("Invalid official email");
      if (personalEmail && !validator.isEmail(personalEmail))
        errors.push("Invalid personal email");
      if (!/^[0-9]{10}$/.test(contact))
        errors.push("Contact must be 10 digits");
      if (isNaN(dob) || isNaN(joiningDate)) errors.push("Invalid dates");

      const age = joiningDate.getFullYear() - dob.getFullYear();
      const bdayPassed =
        joiningDate.getMonth() > dob.getMonth() ||
        (joiningDate.getMonth() === dob.getMonth() &&
          joiningDate.getDate() >= dob.getDate());
      if (age < 18 || (age === 18 && !bdayPassed))
        errors.push("Must be at least 18 years old");

      if (email && (existing.emails.has(email) || seen.emails.has(email)))
        errors.push("Duplicate official email");
      if (
        contact &&
        (existing.contacts.has(contact) || seen.contacts.has(contact))
      )
        errors.push("Duplicate Contact Number");
      if (personalEmail && existing.personalEmails.has(personalEmail))
        errors.push("Duplicate personal email");
      if (aadhar && (existing.aadhars.has(aadhar) || seen.aadhars.has(aadhar)))
        errors.push("Duplicate Aadhar");
      if (pan && (existing.pans.has(pan) || seen.pans.has(pan))) {
        errors.push("Duplicate PAN");
      }
      if (pf && (existing.pfs.has(pf) || seen.pfs.has(pf)))
        errors.push("Duplicate PF");
      if (esi && (existing.esis.has(esi) || seen.esis.has(esi)))
        errors.push("Duplicate ESI");
      if (empId && (existing.empIds.has(empId) || seen.empIds.has(empId)))
        errors.push("Duplicate Employee ID");
      if (
        accountNo &&
        (existing.accountNumbers.has(accountNo) ||
          seen.accountNumbers.has(accountNo))
      )
        errors.push("Duplicate account No");

      // Skip if errors
      if (errors.length > 0) {
        skippedRows.push({ row: i, reason: errors.join(", ") });
        continue;
      }

      if (empId) {
        const [empPrefix] = empId.split("-");

        if (empPrefix !== prefix) {
          errors.push(
            `Employee ID prefix "${empPrefix}" does not match company prefix "${prefix}"`,
          );
        }
      }

      // Mark seen
      safeAddToSet(seen.emails, email);
      safeAddToSet(seen.contacts, contact);
      safeAddToSet(seen.personalEmails, personalEmail);
      safeAddToSet(seen.aadhars, aadhar);
      safeAddToSet(seen.pans, pan);
      safeAddToSet(seen.pfs, pf);
      safeAddToSet(seen.esis, esi);
      safeAddToSet(seen.empIds, empId);

      // Create employee object
      const hashedPassword = await bcrypt.hash(rowData["password"], 10);

      // ============================
      // ✅ Weekly Holiday Rule Validation (Bulk Upload)
      // ============================
      let weeklyRule = null;

      const weeklyOffRuleName = String(rowData["weekly off"] || "").trim();

      if (!weeklyOffRuleName) {
        skippedRows.push({
          row: i,
          reason: "Weekly Off rule name is required",
        });
        continue;
      }

      weeklyRule = await WeeklyHolidays.findOne({
        companyCode: companyCode,
        ruleName: weeklyOffRuleName,
        isActive: true,
      });

      if (!weeklyRule) {
        skippedRows.push({
          row: i,
          reason: `Weekly Off rule not found: "${weeklyOffRuleName}"`,
        });
        continue;
      }

      if (!weeklyRule?.effectiveRules?.length) {
        skippedRows.push({
          row: i,
          reason: `Weekly Off rule "${weeklyOffRuleName}" has no effectiveRules`,
        });
        continue;
      }

      // ✅ Create weekly_off array from effectiveRules
      const weeklyOffArr = weeklyRule.effectiveRules.map((r) => ({
        day_off: r.day,
        weekNumbers: r.weekNumbers,
        offType: r.offType,
      }));

      // 🔹 Create employee directly
      await Employee.create({
        employee_id: empId,
        company_id: company._id, // ✅ REQUIRED field
        employee_type: rowData["employee type"],
        password: hashedPassword,
        joining_date: joiningStr,
        created_at: new Date(),
        employee_details: {
          name: rowData["name"],
          gender: rowData["gender"],
          contact: rowData["contact"],
          email: rowData["email"],
        },
        personal_details: {
          personal_email: rowData["personal email"],
          pan,
          aadharcard: aadhar,
          date_of_birth: dobStr,
        },
        current_address: {
          address_line_1: rowData["current address line 1"],
          address_line_2: rowData["current address line 2"],
          city: rowData["current address city"],
          state: rowData["current address state"],
          pin_code: rowData["current address pin code"],
          landmark: rowData["current address landmark"],
        },
        permanent_address: {
          address_line_1: rowData["permanent address line 1"],
          address_line_2: rowData["permanent address line 2"],
          city: rowData["permanent address city"],
          state: rowData["permanent address state"],
          pin_code: rowData["permanent address pin code"],
          landmark: rowData["permanent address landmark"],
        },
        account_details: {
          bank_details: {
            bank_name: rowData["bank name"],
            account_number: rowData["account number"],
            ifsc_code: rowData["ifsc code"],
            branch_name: rowData["branch name"],
          },
          pf_number: pf,
          esi_number: esi,
        },
        other_details: {
          marital_status: rowData["marital status"],
          passport: rowData["passport"],
          father_name: rowData["father name"],
          mother_name: rowData["mother name"],
          blood_group: rowData["blood group"],
        },
        official_details: {
          role: rowData["role"],
          designation: rowData["designation"],
          department: rowData["department"],
          reporting_manager: rowData["reporting manager"],
          employee_status: rowData["employee status"],
        },
        // weekly_off: rowData["weekly off"]
        //   ?.split(",")
        //   .map((day) => ({ day_off: day.trim() })),
        weekly_off: weeklyOffArr,
        weekly_off_rule_id: weeklyRule._id,
        weekly_off_rule_name: weeklyRule.ruleName,

        job_roles: rowData["job roles"]?.split(",").map((r) => r.trim()),
        insurance_details: {
          insurance_number: rowData["insurance number"],
          insurance_company: rowData["insurance company"],
          ins_start_date: convertToISO(rowData["insurance start date"]),
          ins_end_date: convertToISO(rowData["insurance end date"]),
        },
      });

      await EmailToCompanyCodeMapping.create({
        email,
        company: company._id,
        company_code: companyCode,
      });

      await EmployeeIdToNameMapping.create({
        employee_id: empId,
        name: rowData["name"],
        email,
        company: company._id,
        company_code: companyCode,
      });

      emailsToSend.push({
        personal_email: personalEmail,
        email,
        password: rowData["password"],
        employee_id: empId,
        companyName: company.company_name,
        name: rowData["name"],
      });
    }

    await Promise.all(
      emailsToSend.map((user) =>
        sendLoginCredentials(
          user.personal_email,
          user.email,
          user.password,
          user.employee_id,
          user.companyName,
          user.name,
        ),
      ),
    );

    fs.unlinkSync(filePath);
    if (skippedRows.length > 0) {
      const errorBook = new ExcelJS.Workbook();
      const sheet = errorBook.addWorksheet("Skipped Rows");
      sheet.columns = [
        { header: "Row", key: "row", width: 10 },
        { header: "Reason", key: "reason", width: 60 },
      ];
      skippedRows.forEach((row) => sheet.addRow(row));
      const errorPath = path.join(__dirname, "skipped_rows.xlsx");
      await errorBook.xlsx.writeFile(errorPath);
      return res.download(errorPath, "skipped_rows.xlsx", (err) => {
        if (!err) fs.unlinkSync(errorPath);
      });
    }

    return res.status(200).json({
      message: "Bulk upload successful",
      totalUsersInserted: emailsToSend.length,
    });
  } catch (err) {
    console.error("Bulk Upload Error:", err);
    res.status(500).json({ message: err.message });
  }
};

async function readUpload(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const filePath = req.file.path;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    let jsonData = [];
    workbook.eachSheet((worksheet) => {
      const sheetData = [];
      const headers = [];

      worksheet.eachRow((row, rowIndex) => {
        if (rowIndex === 1) {
          // Store headers from the first row
          row.eachCell((cell) => headers.push(cell.value));
        } else {
          let rowData = {};
          row.eachCell((cell, colIndex) => {
            rowData[headers[colIndex - 1]] = cell.value;
          });
          sheetData.push(rowData);
        }
      });

      jsonData.push({ sheetName: worksheet.name, data: sheetData });
    });

    // Delete file after reading
    fs.unlinkSync(filePath);

    res.json({ success: true, data: jsonData });
  } catch (error) {
    res.status(500).json({ message: "Error processing file", error });
  }
}

async function generateEmployeeExcel(employees, res) {
  try {
    const excelFile = `Company_Employees_${Date.now()}.xlsx`;
    const excelFolder = path.join(__dirname, "..", "public", "uploads");
    const deleteExcel = async (fullFilePath) => {
      await fs.promises.unlink(fullFilePath, (err) => {
        if (err) {
          console.error("Error deleting uploaded file:", err);
        } else {
          console.log("Uploaded file deleted successfully");
        }
      });
    };
    const excelFilePath = path.join(excelFolder, excelFile);
    fs.promises.mkdir(excelFolder, { recursive: true });
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Employees");

    // Define the header for your Excel columns
    worksheet.columns = [
      { header: "Employee ID", key: "employee_id", width: 15 },
      { header: "Name", key: "name", width: 25 },
      { header: "Gender", key: "gender", width: 10 },
      { header: "Contact", key: "contact", width: 15 },
      { header: "Email", key: "email", width: 25 },
      { header: "PAN", key: "pan", width: 15 },
      { header: "Aadharcard", key: "aadharcard", width: 20 },
      { header: "Personal Email", key: "personal_email", width: 25 },
      { header: "Date of Birth", key: "date_of_birth", width: 15 },
      {
        header: "Temporary Address Line 1",
        key: "temporary_address_line1",
        width: 25,
      },
      {
        header: "Temporary Address Line 2",
        key: "temporary_address_line2",
        width: 25,
      },
      { header: "Temporary City", key: "temporary_city", width: 15 },
      { header: "Temporary State", key: "temporary_state", width: 15 },
      { header: "Temporary Pin Code", key: "temporary_pin_code", width: 15 },
      { header: "Permanent City", key: "permanent_city", width: 15 },
      { header: "Permanent State", key: "permanent_state", width: 15 },
      { header: "Permanent Pin Code", key: "permanent_pin_code", width: 15 },
      { header: "Marital Status", key: "marital_status", width: 15 },
      { header: "Passport", key: "passport", width: 15 },
      { header: "Father Name", key: "father_name", width: 25 },
      { header: "Mother Name", key: "mother_name", width: 25 },
      { header: "Blood Group", key: "blood_group", width: 10 },
      { header: "Role", key: "role", width: 20 },
      { header: "Designation", key: "designation", width: 20 },
      { header: "Department", key: "department", width: 20 },
      { header: "Reporting Manager", key: "reporting_manager", width: 25 },
      { header: "Joining Date", key: "joining_date", width: 15 },
      { header: "Employee Status", key: "employee_status", width: 15 },
      // { header: "Payroll Type", key: "payroll_type", width: 15 },
      { header: "ESI Number", key: "esi_number", width: 15 },
      { header: "PF Number", key: "pf_number", width: 15 },
    ];

    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true }; // Make the font bold
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
      };
    });

    // Iterate over the employees array and add rows to the worksheet
    await employees.forEach((employee, req) => {
      worksheet.addRow({
        employee_id: employee.employee_id,
        name: employee.employee_details.name,
        gender: employee.employee_details.gender,
        contact: employee.employee_details.contact,
        email: employee.employee_details.email,
        pan: employee.personal_details.pan,
        aadharcard: employee.personal_details.aadharcard
          ? employee.personal_details.aadharcard.toString()
          : "",
        personal_email: employee.personal_details.personal_email,
        date_of_birth: employee.personal_details.date_of_birth,
        temporary_address_line1: employee.temporary_address.address_line_1,
        temporary_address_line2: employee.temporary_address.address_line_2,
        temporary_city: employee.temporary_address.city,
        temporary_state: employee.temporary_address.state,
        temporary_pin_code: employee.temporary_address.pin_code,
        permanent_city: employee.permanent_address.city,
        permanent_state: employee.permanent_address.state,
        permanent_pin_code: employee.permanent_address.pin_code,
        marital_status: employee.other_details.marital_status,
        passport: employee.other_details.passport,
        father_name: employee.other_details.father_name,
        mother_name: employee.other_details.mother_name,
        blood_group: employee.other_details.blood_group,
        role: employee.official_details.role,
        designation: employee.official_details.designation,
        department: employee.official_details.department,
        reporting_manager: employee.official_details.reporting_manager,
        joining_date: employee.official_details.joining_date,
        employee_status: employee.official_details.employee_status,
        payroll_type: employee.official_details.payroll_type,
        esi_number: employee.account_details.esi_number,
        pf_number: employee.account_details.pf_number,
      });
    });

    // Save the workbook to a file
    await workbook.xlsx.writeFile(excelFilePath);
    await downloadFileExcel(excelFilePath, excelFile, res);
    res.on("finish", async () => {
      try {
        await deleteExcel(excelFilePath);
        console.log("Uploaded Excel deleted after file download.");
      } catch (err) {
        console.error("Error deleting the uploaded Excel file:", err);
      }
    });

    console.log("Excel file created and downloaded successfully!");
  } catch (error) {
    console.error("Error creating Excel file:", error);
  }
}

function normalizeKeys(employeeData) {
  return {
    company_code: employeeData["Company Code"],
    employee_type: employeeData["Employee Type"],
    name: employeeData["Name"],
    gender: employeeData["Gender"],
    contact: employeeData["Contact"],
    email: getFieldAsText(employeeData["Email"]),
    password: getFieldAsText(employeeData["Password"]),
    pan: employeeData["PAN"],
    personal_email: getFieldAsText(employeeData["Personal Email"]),
    date_of_birth: employeeData["Date of Birth"],
    temporary_address_state: employeeData["Temporary Address State"],
    temporary_address_city: employeeData["Temporary Address City"],
    temporary_address_pin_code: employeeData["Temporary Address Pin Code"],
    permanent_address_state: employeeData["Permanent Address State"],
    permanent_address_city: employeeData["Permanent Address City"],
    permanent_address_pin_code: employeeData["Permanent Address Pin Code"],
    marital_status: employeeData["Marital Status"],
    passport: employeeData["Passport"],
    father_name: employeeData["Father Name"],
    mother_name: employeeData["Mother Name"],
    blood_group: employeeData["Blood Group"],
    role: employeeData["Role"],
    designation: employeeData["Designation"],
    department: employeeData["Department"],
    reporting_manager: employeeData["Reporting Manager"],
    joining_date: employeeData["Joining Date"],
    employee_status: employeeData["Employee Status"],
    // payroll_type: employeeData["Payroll Type"],
    esi_number: employeeData["ESI Number"],
    pf_number: employeeData["PF Number"],
  };
}
function getFieldAsText(field) {
  // Check if the field (email or password) is an object with a 'text' and 'hyperlink' property
  if (typeof field === "object" && field !== null) {
    return field.text || field.hyperlink || ""; // Use 'text', fallback to 'hyperlink' if available
  }
  return field; // If it's not an object, return as is (i.e., already a string)
}
// download excel file from json function
const downloadFileExcel = async (excelFilePath, excelFile, res) => {
  try {
    if (fs.existsSync(excelFilePath)) {
      // If the file exist then only run the below code else file not found
      res.download(excelFilePath, excelFile, (err) => {
        //the download function is used to download the file on the frontend
        if (err) {
          console.error("Error downloading file:", err);
          res.status(500).send("Error downloading file"); // server can't fulfill a request
        } else {
          console.log("File downloaded successfully ");
        }
      });
    } else {
      res.status(404).send("File not found");
    }
  } catch (err) {
    res.status(400).send("Error: " + err);
  }
};

// Download File
function downloadFile(req, res) {
  downloadFileExcel(logFilePath, logFileName, res); //calling the downloadFileExcel function
}

async function excelTemplate(req, res) {
  try {
    const fileName = "excelTemplate.xlsx";
    const filePath = path.join(__dirname, "..", "public", "uploads", fileName);
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Employee");
    // Get companyCode from cookies or query
    const companyCode =
      req.cookies?.companyCode || req.query?.companyCode || null;

    if (!companyCode) {
      return res.status(400).json({
        success: false,
        message: "Company code is required (via cookie or query).",
      });
    }

    // Helper to delete file after download
    const deleteExcel = async (fullFilePath) => {
      try {
        await fs.promises.unlink(fullFilePath);
        console.log("Template file deleted from the server.");
      } catch (err) {
        console.error("Error deleting uploaded file:", err);
      }
    };

    worksheet.columns = [
      { header: "Employee ID*", key: "employee_id", width: 15 },
      { header: "Company Code*", key: "company_code", width: 15 },
      { header: "Employee Type*", key: "employee_type", width: 18 },

      // Employee Details
      { header: "Name*", key: "name", width: 20 },
      { header: "Gender*", key: "gender", width: 10 },
      { header: "Contact*", key: "contact", width: 15 },
      { header: "Email*", key: "email", width: 30 },
      { header: "Password*", key: "password", width: 20 },

      // Personal Details
      { header: "PAN*", key: "pan", width: 15 },
      { header: "Aadhar Card*", key: "aadharcard", width: 18 },
      { header: "Personal Email", key: "personal_email", width: 30 },
      { header: "Date of Birth*", key: "date_of_birth", width: 15 },

      // Current Address
      {
        header: "Current Address Line 1",
        key: "current_address_line_1",
        width: 30,
      },
      {
        header: "Current Address Line 2",
        key: "current_address_line_2",
        width: 30,
      },
      {
        header: "Current Address City",
        key: "current_address_city",
        width: 25,
      },
      {
        header: "Current Address State",
        key: "current_address_state",
        width: 25,
      },
      {
        header: "Current Address Pin Code",
        key: "current_address_pin_code",
        width: 20,
      },
      {
        header: "Current Address Landmark",
        key: "current_address_landmark",
        width: 25,
      },

      // Permanent Address
      {
        header: "Permanent Address Line 1",
        key: "permanent_address_line_1",
        width: 30,
      },
      {
        header: "Permanent Address Line 2",
        key: "permanent_address_line_2",
        width: 30,
      },
      {
        header: "Permanent Address City",
        key: "permanent_address_city",
        width: 25,
      },
      {
        header: "Permanent Address State",
        key: "permanent_address_state",
        width: 25,
      },
      {
        header: "Permanent Address Pin Code",
        key: "permanent_address_pin_code",
        width: 20,
      },
      {
        header: "Permanent Address Landmark",
        key: "permanent_address_landmark",
        width: 25,
      },

      // Other Details
      { header: "Marital Status*", key: "marital_status", width: 15 },
      { header: "Passport", key: "passport", width: 20 },
      { header: "Father Name", key: "father_name", width: 20 },
      { header: "Mother Name", key: "mother_name", width: 20 },
      { header: "Blood Group", key: "blood_group", width: 10 },

      // Official Details
      { header: "Role", key: "role", width: 20 },
      { header: "Designation*", key: "designation", width: 20 },
      { header: "Department", key: "department", width: 20 },
      { header: "Reporting Manager*", key: "reporting_manager", width: 25 },
      { header: "Joining Date*", key: "joining_date", width: 15 },
      { header: "Employee Status*", key: "employee_status", width: 15 },
      // { header: "Payroll Type", key: "payroll_type", width: 15 },

      // Bank Details
      { header: "Bank Name", key: "bank_name", width: 20 },
      { header: "Account Number*", key: "account_number", width: 20 },
      { header: "IFSC Code*", key: "ifsc_code", width: 15 },
      { header: "Branch Name", key: "branch_name", width: 20 },

      // ESI / PF
      { header: "ESI Number", key: "esi_number", width: 15 },
      { header: "PF Number", key: "pf_number", width: 15 },

      // Miscellaneous
      { header: "Weekly Off*", key: "weekly_off_rule_name", width: 25 },
      { header: "Job Roles*", key: "job_roles", width: 20 },
      // { header: "Verify Location", key: "verify_location", width: 15 },

      // Insurance
      { header: "Insurance Number", key: "insurance_number", width: 20 },
      { header: "Insurance Company", key: "insurance_company", width: 25 },
      { header: "Insurance Start Date", key: "ins_start_date", width: 20 },
      { header: "Insurance End Date", key: "ins_end_date", width: 20 },
    ];

    // Make header bold
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true };
    });

    // Add one row of sample data
    worksheet.addRow({
      // Basic
      employee_id: "EMP001",
      company_code: companyCode,
      employee_type: "In Company",

      // Employee Details
      name: "John Doe",
      gender: "Male",
      contact: "9876543210",
      email: "john.doe@example.com",
      password: "Sample@123",

      // Personal Details
      pan: "ABCDE1234F",
      aadhar_card: "123456789012",
      personal_email: "john.personal@example.com",
      date_of_birth: "1990-05-15",

      // Current Address
      current_address_line_1: "123 Street",
      current_address_line_2: "Near Park",
      current_address_city: "New Delhi",
      current_address_state: "Delhi",
      current_address_pin_code: "110001",
      current_address_landmark: "Opposite Metro",

      // Permanent Address
      permanent_address_line_1: "456 Colony",
      permanent_address_line_2: "Behind Mall",
      permanent_address_city: "Lucknow",
      permanent_address_state: "Uttar Pradesh",
      permanent_address_pin_code: "226001",
      permanent_address_landmark: "Near Police Station",

      // Other Details
      marital_status: "Single",
      passport: "N1234567",
      father_name: "Mr. Sharma",
      mother_name: "Mrs. Sharma",
      blood_group: "B+",

      // Official
      role: "Developer",
      designation: "Software Engineer",
      department: "IT",
      reporting_manager: "Jane Smith",
      joining_date: "2024-01-01",
      employee_status: "Active",
      payroll_type: "Monthly",

      // Bank Details
      bank_name: "State Bank of India",
      account_number: "123456789012",
      ifsc_code: "SBIN0001234",
      branch_name: "Connaught Place",

      // ESI / PF
      esi_number: "ESI123456",
      pf_number: "PF987654",

      // Weekly Off & Job Roles
      weekly_off_rule_name: "weekly off rule name",
      job_roles: "admin,user",
      verify_location: "true",

      // Insurance
      insurance_number: "INS12345678",
      insurance_company: "XYZ Health",
      ins_start_date: "2024-01-01",
      ins_end_date: "2025-01-01",
    });

    await workbook.xlsx.writeFile(filePath);
    console.log(`Template file created at ${filePath}`);
    await downloadFileExcel(filePath, fileName, res);
    console.log("Template file Downloaded");

    res.on("finish", async () => {
      await deleteExcel(filePath);
    });
  } catch (err) {
    console.error("Error in generating template: ", err);
    res.status(500).send("Error generating Excel template.");
  }
}

async function downloadSampleGeneralHolidays(req, res) {
  try {
    const fileName = "sample_general_holidays.xlsx";
    const filePath = path.join(__dirname, "..", "public", "uploads", fileName);
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("General Holidays");

    const deleteExcel = async (fullFilePath) => {
      await fs.promises.unlink(fullFilePath, (err) => {
        if (err) {
          console.error("Error deleting uploaded file:", err);
        } else {
          console.log("Uploaded file deleted successfully");
        }
      });
    };

    // Define headers based on your HolidayGroup schema
    const headers = [
      { header: "Company Code", key: "company_code", width: 15 },
      { header: "Group Name", key: "group_name", width: 20 },
      { header: "Description", key: "description", width: 30 },
      {
        header: "Leave Year Start Date (YYYY-MM-DD)",
        key: "leave_year_start_date",
        width: 20,
      },
      {
        header: "Leave Year End Date (YYYY-MM-DD)",
        key: "leave_year_end_date",
        width: 30,
      },
      {
        header: "leave1_holiday_date (YYYY-MM-DD)",
        key: "leave1_holiday_date",
        width: 20,
      },
      { header: "leave1_holiday_name", key: "leave1_holiday_name", width: 20 },
      {
        header: "leave1_isoptionalholiday ",
        key: "leave1_isoptionalholiday",
        width: 30,
      },
      {
        header: "leave2_holiday_date (YYYY-MM-DD)",
        key: "leave2_holiday_date",
        width: 20,
      },
      { header: "leave2_holiday_name", key: "leave2_holiday_name", width: 20 },
      {
        header: "leave2_isoptionalholiday ",
        key: "leave2_isoptionalholiday",
        width: 30,
      },
      {
        header: "leave3_holiday_date (YYYY-MM-DD)",
        key: "leave3_holiday_date",
        width: 20,
      },
      { header: "leave3_holiday_name", key: "leave3_holiday_name", width: 30 },
      {
        header: "leave3_isoptionalholiday (TRUE/FALSE)",
        key: "leave3_isoptionalholiday",
        width: 20,
      },

      {
        header: "leave4_holiday_date (YYYY-MM-DD)",
        key: "leave4_holiday_date",
        width: 20,
      },
      { header: "leave4_holiday_name", key: "leave4_holiday_name", width: 30 },
      {
        header: "leave4_isoptionalholiday ",
        key: "leave4_isoptionalholiday",
        width: 20,
      },
    ];

    worksheet.columns = headers;

    // Make the header row bold
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true };
    });

    // Add sample data based on your HolidayGroup schema
    worksheet.addRow({
      company_code: 1,
      group_name: "Sample Group",
      description: "Sample description",
      leave_year_start_date: "2025-01-01",
      leave_year_end_date: "2025-12-31",
      leave1_holiday_date: "2025-04-29",
      leave1_holiday_name: "Sample Holiday 1",
      leave1_isoptionalholiday: false,
      leave2_holiday_date: "2025-05-09",
      leave2_holiday_name: "Sample Holiday 2",
      leave2_isoptionalholiday: false,
      leave3_holiday_date: "2025-05-08",
      leave3_holiday_name: "Sample Holiday 3",
      leave3_isoptionalholiday: false,
    });

    await workbook.xlsx.writeFile(filePath);
    console.log(`Sample General Holidays template file created at ${filePath}`);
    await downloadFileExcel(filePath, fileName, res);
    console.log("Sample General Holidays template file Downloaded");

    res.on("finish", async () => {
      try {
        await deleteExcel(filePath);
        console.log(
          "Sample General Holidays template file deleted from the server.",
        );
      } catch (err) {
        console.error("Error deleting the sample template file", err);
      }
    });
  } catch (err) {
    console.error(
      "Error in generating sample General Holidays template: ",
      err,
    );
    res.status(500).send("Error generating sample template.");
  }
}
// Function to generate and download the sample Excel for Weekly Offs
async function downloadSampleForWeekOff(req, res) {
  try {
    const fileName = "sample_weekly_offs.xlsx";
    const filePath = path.join(__dirname, "..", "public", "uploads", fileName);
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Weekly Offs");

    // to delete the file created in the upload folder
    const deleteExcel = async (fullFilePath) => {
      await fs.promises.unlink(fullFilePath, (err) => {
        if (err) {
          console.error("Error deleting uploaded file:", err);
        } else {
          console.log("Uploaded file deleted successfully");
        }
      });
    };

    worksheet.columns = [
      { header: "Company Code", key: "company_code", width: 15 },
      { header: "WeekDay Name", key: "weekDay_name", width: 20 },

      {
        header: "Leave Year Start Date (YYYY-MM-DD)",
        key: "leave_year_start_date",
        width: 30,
      },
      {
        header: "Leave Year End Date (YYYY-MM-DD)",
        key: "leave_year_end_date",
        width: 30,
      },
      { header: "Week Days (Comma Separated)", key: "weekDays", width: 30 },
      {
        header: "Week Numbers (Comma Separated)",
        key: "weekNumbers",
        width: 35,
      },
    ];

    // Make the header row (first row) bold
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true }; // Make the font bold
    });

    worksheet.addRow({
      company_code: 1,
      weekDay_name: "first WeekOff",
      leave_year_start_date: "2025-01-01",
      leave_year_end_date: "2025-12-31",
      weekDays: "Saturday,Sunday",
      weekNumbers: "1,3,5",
    });
    worksheet.addRow({
      company_code: 2,
      weekDay_name: " WeekOff",
      leave_year_start_date: "2025-01-01",
      leave_year_end_date: "2025-12-31",
      weekDays: "Sunday",
      weekNumbers: "2,4",
    });

    await workbook.xlsx.writeFile(filePath);
    console.log(`Sample Weekly Offs template file created at ${filePath}`);
    await downloadFileExcel(filePath, fileName, res);
    console.log("Sample Weekly Offs template file Downloaded");
    res.on("finish", async () => {
      try {
        await deleteExcel(filePath);
        console.log(
          "Sample Weekly Offs template file deleted from the server.",
        );
      } catch (err) {
        console.error("Error deleting the sample template file", err);
      }
    });
  } catch (err) {
    console.error("Error in generating sample Weekly Offs template: ", err);
    res.status(500).send("Error generating sample template.");
  }
}

const uploadBulkWeekOff = async (req, res) => {
  console.log("Inside uploadBulkWeekOff", req.file, req.params);

  try {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const filePath = req.file.path;
    const companyCode = req.params.companyCode;

    if (!companyCode) {
      return res.status(400).json({ message: "Company code not provided" });
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    let jsonData = [];
    let missingFields = [];

    workbook.eachSheet((worksheet) => {
      let headers = [];
      let mandatoryFields = [];

      worksheet.eachRow((row, rowIndex) => {
        if (rowIndex === 1) {
          row.eachCell((cell) => {
            // Normalize headers to lowercase for consistent access
            const headerValue = cell?.value?.toString()?.toLowerCase()?.trim();
            if (headerValue) {
              headers.push(headerValue);
              if (headerValue.includes("*")) {
                mandatoryFields.push(headerValue.replace("*", "").trim());
              }
            }
          });
        } else {
          let rowData = {};
          let missingFieldsForRow = [];

          row.eachCell((cell, colIndex) => {
            const cleanHeader = headers[colIndex - 1]?.replace("*", "").trim();
            rowData[cleanHeader] = cell?.value;
          });

          // Check mandatory fields
          mandatoryFields.forEach((field) => {
            if (!rowData[field]) {
              missingFieldsForRow.push(field);
            }
          });

          if (missingFieldsForRow.length > 0) {
            missingFields.push({
              row: rowIndex,
              missingFields: missingFieldsForRow.join(", "),
            });
          } else {
            jsonData.push(rowData);
          }
        }
      });
    });

    // Handle missing fields report
    if (missingFields.length > 0) {
      const missingWorkbook = new ExcelJS.Workbook();
      const missingSheet = missingWorkbook.addWorksheet("Missing Fields");

      missingSheet.columns = [
        { header: "Row", key: "row", width: 10 },
        { header: "Missing Fields", key: "missingFields", width: 50 },
      ];

      missingFields.forEach((entry) => missingSheet.addRow(entry));

      const missingFilePath = path.join(
        __dirname,
        "missing_weekoff_fields.xlsx",
      );
      await missingWorkbook.xlsx.writeFile(missingFilePath);

      return res.download(
        missingFilePath,
        "missing_weekoff_fields.xlsx",
        (err) => {
          if (err) console.error("Error sending file", err);
          if (fs.existsSync(missingFilePath)) fs.unlinkSync(missingFilePath);
        },
      );
    }

    const insertedRules = [];

    for (const data of jsonData) {
      const convertToISO = (dateStr) => {
        if (!dateStr) return null;
        const date = new Date(dateStr);
        return isNaN(date.getTime()) ? null : date.toISOString().split("T")[0];
      };

      // Extract Fields
      // Note: Keys are lowercase because we normalized headers in the loop above
      const weekDayName = data["weekday name"]; // ⭐ Added handling for WeekDay Name
      const leaveYearStartDate = convertToISO(
        data["leave year start date (yyyy-mm-dd)"],
      );
      const leaveYearEndDate = convertToISO(
        data["leave year end date (yyyy-mm-dd)"],
      );
      const weekDaysString = data["week days (comma separated)"]
        ?.toString()
        ?.trim();
      const weekNumbersString = data["week numbers (comma separated)"]
        ?.toString()
        ?.trim();

      // Validate required fields (weekDayName is required in your Schema)
      if (
        !weekDayName ||
        !leaveYearStartDate ||
        !leaveYearEndDate ||
        !weekDaysString
      ) {
        console.warn("Skipping row due to missing fields:", data);
        continue;
      }

      const weekDays = weekDaysString.split(",").map((day) => day.trim());

      // Handle "All" or specific numbers
      const weekNumbers =
        weekNumbersString?.toLowerCase() !== "all"
          ? weekNumbersString
              .split(",")
              .map((num) => parseInt(num.trim(), 10))
              .filter(Number.isInteger)
          : [1, 2, 3, 4, 5]; // Default to all 5 weeks if "All" or empty (based on your Schema needs)

      // Duplicate Check
      // We check if a rule already exists for this Company + WeekDays + WeekNumbers + Year
      const existingRule = await WeeklyHolidays.findOne({
        companyCode,
        weekDays: { $all: weekDays },
        weekNumbers: { $all: weekNumbers },
        // Optional: You might want to check overlap of dates too, but this is a basic check
      });

      if (existingRule) {
        console.log("Duplicate rule found, skipping:", data);
        continue;
      }

      // Create new Rule
      const newHolidayRule = new WeeklyHolidays({
        companyCode,
        weekDay_name: weekDayName,
        weekDays,
        weekNumbers,
        // Note: Your provided Schema didn't show 'leaveType' or 'leaveYear',
        // but if your DB has them, keep these lines.
        // If strict schema is on, these might be ignored if not in Schema.
        leaveType: data["leave type"] || "Weekly Off",
        leaveYear: {
          startDate: new Date(leaveYearStartDate),
          endDate: new Date(leaveYearEndDate),
        },
      });

      await newHolidayRule.save();
      insertedRules.push(newHolidayRule);
    }

    if (insertedRules.length > 0) {
      return res.status(200).json({
        message: "Bulk week off rules created successfully",
        data: insertedRules,
      });
    } else {
      return res.status(200).json({
        message:
          "No new rules were inserted (all may be duplicates or invalid)",
      });
    }
  } catch (err) {
    console.error("Error in uploadBulkWeekOff", err);
    res
      .status(500)
      .json({ message: "Internal Server Error", error: err.message });
  } finally {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
  }
};

const uploadBulkGeneralHolidays = async (req, res) => {
  console.log(
    "Inside uploadBulkGeneralHolidays",
    req.file?.filename,
    req.params,
  );

  try {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const filePath = req.file.path;
    const companyCode = req.params.companyCode;

    if (!companyCode) {
      return res.status(400).json({ message: "Company code not provided" });
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);

    const worksheet = workbook.getWorksheet(1);
    if (!worksheet) {
      return res
        .status(400)
        .json({ message: "No worksheet found in the file." });
    }

    // 1. Extract Headers (Row 1) and Normalize them
    const headers = worksheet
      .getRow(1)
      .values.slice(1) // ExcelJS values are 1-based
      .map((value) => formatString(value));

    const data = [];
    const errors = [];

    // 2. Extract Data (Row 2+)
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // Skip header

      const rowData = {};
      row.eachCell((cell, colNumber) => {
        const header = headers[colNumber - 1];
        if (header) {
          rowData[header] = cell.value;
        }
      });
      data.push(rowData);
    });

    console.log(`Extracted ${data.length} rows.`);

    const processedGroups = [];

    for (const rowData of data) {
      const rowIndex = data.indexOf(rowData) + 2;

      // Basic Fields
      const groupName = formatString(rowData["group name"]);
      const description = rowData["description"];

      // Find Start/End Date keys flexibly (ignoring specific suffixes)
      const keys = Object.keys(rowData);
      const startKey = keys.find((k) => k.includes("leave year start date"));
      const endKey = keys.find((k) => k.includes("leave year end date"));

      const leaveYearStartDate = convertToISO(rowData[startKey]);
      const leaveYearEndDate = convertToISO(rowData[endKey]);

      if (!groupName || !leaveYearStartDate || !leaveYearEndDate) {
        errors.push({
          row: rowIndex,
          message:
            "Missing mandatory fields (group name, leave year start/end)",
        });
        continue;
      }

      // 3. ⭐ FIX: Extract Dynamic Leave Columns using Regex
      const leaves = [];

      // We look for any key that contains "leave" followed by a number, followed by "_holiday_date"
      keys.forEach((key) => {
        // Regex matches: leave1_holiday_date, leave2_holiday_date, etc.
        // It captures the number in group 1
        const dateMatch = key.match(/leave(\d+)_holiday_date/);

        if (dateMatch) {
          const index = dateMatch[1]; // e.g., "1", "2"

          // Get the Date Value
          const holidayDate = convertToISO(rowData[key]);

          // Find corresponding Name and Optional keys
          // We search for keys containing "leaveX_holiday_name" etc.
          const nameKey = keys.find((k) =>
            k.includes(`leave${index}_holiday_name`),
          );
          const optionalKey = keys.find((k) =>
            k.includes(`leave${index}_isoptionalholiday`),
          );

          const holidayName = formatString(rowData[nameKey]);

          // Handle Boolean safely (Excel might return true/false boolean or string)
          const rawOptional = rowData[optionalKey];
          const isOptionalHoliday =
            String(rawOptional).toLowerCase() === "true";

          if (holidayDate && holidayName) {
            leaves.push({
              holiday_date: new Date(holidayDate),
              holiday_name: holidayName,
              isOptionalHoliday: isOptionalHoliday,
            });
          }
        }
      });

      console.log(`Row ${rowIndex}: Found ${leaves.length} leaves.`);

      try {
        const existingGroup = await HolidayGroup.findOne({
          company_code: parseInt(companyCode),
          groupName: groupName,
        });

        if (existingGroup) {
          errors.push({
            row: rowIndex,
            message: `Duplicate group name '${groupName}' found`,
          });
          continue;
        }

        const newGroup = new HolidayGroup({
          company_code: parseInt(companyCode),
          groupName: groupName,
          description: description,
          leaves: leaves, // ⭐ Now this should be populated
          leaveYear: {
            startDate: new Date(leaveYearStartDate),
            endDate: new Date(leaveYearEndDate),
          },
          leaveType: "general",
        });

        await newGroup.save();
        processedGroups.push(newGroup);
      } catch (dbError) {
        console.error("Database error:", dbError);
        errors.push({
          row: rowIndex,
          message: `Database error: ${dbError.message}`,
        });
      }
    }

    // 4. Handle Errors File Generation
    if (errors.length > 0) {
      const errorWorkbook = new ExcelJS.Workbook();
      const errorSheet = errorWorkbook.addWorksheet("Errors");
      errorSheet.addRow(["Row", "Message"]);
      errors.forEach((err) => errorSheet.addRow([err.row, err.message]));

      const errorFilePath = path.join(__dirname, "holiday_upload_errors.xlsx");
      await errorWorkbook.xlsx.writeFile(errorFilePath);

      return res.download(
        errorFilePath,
        "holiday_upload_errors.xlsx",
        (err) => {
          if (err) console.error("Error sending file", err);
          if (fs.existsSync(errorFilePath)) fs.unlinkSync(errorFilePath);
        },
      );
    }

    if (processedGroups.length > 0) {
      return res.status(200).json({
        message: "Bulk general holidays upload successful",
        data: processedGroups,
      });
    } else {
      return res
        .status(200)
        .json({ message: "No valid holiday groups processed" });
    }
  } catch (err) {
    console.error("Error in uploadBulkGeneralHolidays", err);
    res
      .status(500)
      .json({ message: "Internal Server Error", error: err.message });
  } finally {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
  }
};

// Helper function to format string (remove extra spaces, lowercase)
function formatString(str) {
  return str?.replace(/\s+/g, " ")?.trim()?.toLowerCase();
}

//download employee details in excel file by giving company code
async function downloadExcel(req, res) {
  const companyCode = req.params.companyCode;

  try {
    const company = await Company.findOne({ company_code: companyCode }).select(
      "employees",
    );

    if (!company) {
      return res.status(404).json({
        message: `Company not found with company code ${companyCode}.`,
        success: false,
      });
    }
    if (!company.employees || company.employees.length === 0) {
      return res.status(404).json({
        message: `No employees found for company code ${companyCode}`,
      });
    }

    const employees = company.employees;
    // console.log(employees);
    //  await createExcelFromJson(employees,res);
    await generateEmployeeExcel(employees, res);
  } catch (error) {
    console.log("Error :", error);
  }
}

async function createExcelFile(companyCode, selectedFields, headerMapping) {
  try {
    console.log("Looking for company with code:", companyCode);
    let company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      console.log("Oops! Company not found");
      return null;
    }

    console.log("Preparing employee data...");
    let employeeList = company.employees.map((emp) => {
      let employeeData = {};
      selectedFields.forEach((field) => {
        let value = getNestedProperty(emp, field);
        employeeData[headerMapping[field] || field] =
          value !== undefined ? value : "N/A";
      });
      return employeeData;
    });

    console.log("Creating Excel workbook...");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Employees");

    const headers = selectedFields.map(
      (field) => headerMapping[field] || field,
    );
    worksheet.addRow(headers);

    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).alignment = {
      vertical: "middle",
      horizontal: "center",
    };

    employeeList.forEach((employee) => {
      worksheet.addRow(Object.values(employee));
    });

    worksheet.columns.forEach((column) => {
      let maxLength = 0;
      column.eachCell({ includeEmpty: true }, (cell) => {
        const columnLength = cell.value ? cell.value.toString().length : 10;
        if (columnLength > maxLength) {
          maxLength = columnLength;
        }
      });
      column.width = Math.min(maxLength + 2, 50);
    });

    console.log("Saving Excel file...");
    let fileName = `Company_${companyCode}_Employees_${Date.now()}.xlsx`;

    let folderPath;
    if (companyCode === "1") {
      folderPath = path.join(__dirname, "..", "company-assets", "1", "reports");
    } else {
      folderPath = path.join(
        __dirname,
        "..",
        "company-assets",
        "reports",
        companyCode,
      );
    }

    let filePath = path.join(folderPath, fileName);

    await fs.mkdir(folderPath, { recursive: true });
    await workbook.xlsx.writeFile(filePath);

    console.log("Wohoo! Excel file created successfully!");
    return fileName;
  } catch (err) {
    console.log("Oh no! Something went wrong:", err);
    return null;
  }
}

function getNestedProperty(obj, path) {
  return path
    .split(".")
    .reduce(
      (current, key) =>
        current && current[key] !== undefined ? current[key] : undefined,
      obj,
    );
}

async function uploadExcelFile(req, res) {
  try {
    upload.single("excelFile")(req, res, async function (err) {
      if (err instanceof multer.MulterError) {
        return res
          .status(400)
          .json({ message: "Multer error: " + err.message });
      } else if (err) {
        return res
          .status(500)
          .json({ message: "Unknown error: " + err.message });
      }

      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }

      const filePath = req.file.path;
      const fileName = req.file.filename;

      try {
        await processExcelFile(filePath);
        res.status(200).json({
          message: "File uploaded and processed successfully",
          fileName: fileName,
          filePath: filePath,
        });
      } catch (processError) {
        res.status(400).json({
          message: "File uploaded but processing failed",
          error: processError.message,
        });
      }
    });
  } catch (error) {
    console.error("Error in uploadExcelFile:", error);
    res.status(500).json({ message: "Server error during file upload" });
  }
}

async function processExcelFile(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.getWorksheet(1);

  const jsonData = [];
  const headers = [];
  const errors = [];

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) {
      headers.push(...row.values.slice(1));
    } else {
      const rowData = {};
      row.eachCell((cell, colNumber) => {
        rowData[headers[colNumber - 1]] = cell.value;
      });
      jsonData.push(rowData);
    }
  });

  for (let [index, row] of jsonData.entries()) {
    try {
      await validateAndProcessRow(row, index + 2, errors);
    } catch (error) {
      errors.push(`Row ${index + 2}: ${error.message}`);
    }
  }

  if (errors.length > 0) {
    await writeErrorLog(errors);
    throw new Error(
      "Errors occurred during processing. Check the error log for details.",
    );
  }
}

async function validateAndProcessRow(row, rowNumber, errors) {
  const requiredFields = [
    "company_code",
    "employee_id",
    "name",
    "contact",
    "email",
  ];
  for (let field of requiredFields) {
    if (!row[field]) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  const company = await Company.findOne({ company_code: row.company_code });

  if (!company) {
    throw new Error(
      `No company exists with code: ${row.company_code}. Check Company Code.`,
    );
  }

  // const existingEmployee = company.employees.find(
  //   (emp) => emp.employee_id === row.employee_id
  // );
  const existingEmployee = await Employee.findOne({
    employee_id: row.employee_id,
    company_code: company.company_code,
  });
  if (existingEmployee) {
    throw new Error(
      `Employee with ID ${row.employee_id} already exists in the company.`,
    );
  }

  const employeeData = {
    employee_id: row.employee_id,
    employee_details: {
      name: row.name,
      gender: row.gender,
      contact: row.contact,
      email: row.email,
    },
    personal_details: {
      pan: row.pan,
      aadharcard: row.aadharcard,
      personal_email: row.personal_email,
      date_of_birth: row.date_of_birth,
    },
    temporary_address: {
      state: row.temp_state,
      city: row.temp_city,
      pin_code: row.temp_pin_code,
      address_line_1: row.temp_address_line_1,
      address_line_2: row.temp_address_line_2,
    },
    permanent_address: {
      state: row.perm_state,
      city: row.perm_city,
      pin_code: row.perm_pin_code,
      address_line1: row.perm_address_line1,
      address_line2: row.perm_address_line2,
    },
    other_details: {
      marital_status: row.marital_status,
      passport: row.passport,
      father_name: row.father_name,
      mother_name: row.mother_name,
      blood_group: row.blood_group,
    },
    official_details: {
      role: row.role,
      designation: row.designation,
      department: row.department,
      reporting_manager: row.reporting_manager,
      joining_date: row.joining_date,
      employee_status: row.employee_status,
      payroll_type: row.payroll_type,
    },
    account_details: {
      bank_details: {
        account_name: row.account_name,
        account_number: row.account_number,
        ifsc_code: row.ifsc_code,
      },
      esi_number: row.esi_number,
      pf_number: row.pf_number,
    },
  };

  // company.employees.push(employeeData);
  // await company.save();

  const newEmployee = new Employee(employeeData);
  await newEmployee.save();
}

async function writeErrorLog(errors) {
  const logPath = path.join(__dirname, "..", "logs", "excel_import_errors.log");
  await fs.writeFile(logPath, errors.join("\n"));
}

module.exports = {
  createExcelFile,
  uploadExcelFile,
  downloadExcel,
  uploadBulk,
  downloadFile,
  excelTemplate,
  readUpload,
  downloadSampleGeneralHolidays,
  downloadSampleForWeekOff,
  uploadBulkWeekOff,
  uploadBulkGeneralHolidays,
};
