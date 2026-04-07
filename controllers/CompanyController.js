const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const EmailToCompanyCodeMapping = require("../models/EmailToCompanyCodeMapping");
const EmployeeIdToNameMapping = require("../models/EmployeeIdToNameMapping");
const CompanyPrefix = require("../models/CompanyPrefixModel");
const bcrypt = require("bcryptjs");
const validator = require("validator");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const { sendLoginCredentials } = require("../mail templates/loginCredentials");
const { log } = require("console");
const WeeklyHolidays = require("../models/WeeklyHolidays");
const LeaveTemplate = require("../models/LeaveTemplateModel");
const Attendance = require("../models/AttendanceModel");
// Multer storage configuration
const imageStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const folderPath = path.join(
      __dirname,
      `../company-assets/${req.nextCompanyCode}`,
    );

    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath, { recursive: true });
      console.log(`Folder created: ${folderPath}`);
    } else {
      console.log(`Folder already exists: ${folderPath}`);
    }

    cb(null, folderPath);
  },
  filename: function (req, file, cb) {
    cb(null, "logo.png"); // Adjust the file extension if necessary
  },
});

const uploadImage = multer({ storage: imageStorage });

// Route handler
module.exports.addNewCompany = async (req, res, next) => {
  try {
    const companyCode = req.cookies.companyCode;

    // check if user is a super admin or not
    if (companyCode != 0) {
      return res.status(403).json({
        message: "You can't create a new company. You are not a super admin.",
        error: true,
      });
    }
    console.log(1);
    console.log("Incoming req.body.data:", req.body);

    // Fetch all companies in sorted order to calculate the next company code
    const allCompanies = await Company.find().sort({ company_code: 1 });
    console.log(2);
    // Get the last used company code
    const lastCompanyCode = allCompanies.at(-1)?.company_code || 0; // Use 0 if no companies exist
    console.log(3);
    // New company code will be lastCompanyCode + 1
    const nextCompanyCode = lastCompanyCode + 1;
    req.nextCompanyCode = nextCompanyCode;
    console.log(4);
    uploadImage.single("image")(req, res, async function (err) {
      if (err) {
        return res
          .status(400)
          .json({ message: "Error uploading image", error: err.message });
      }
      console.log(5);
      // Now the file is uploaded, proceed with the rest of your logic
      const nextCompanyCode = req.nextCompanyCode;
      console.log("Next Company Code:", nextCompanyCode);
      console.log(6);
      // const jsonData = req.body;

      // // Parse JSON data
      // let data;
      // try {
      //   data = JSON.parse(jsonData);
      // } catch (parseError) {
      //   return res
      //     .status(400)
      //     .json({ message: "Invalid JSON data", error: parseError.message });
      // }

      const data = req.body; // ✅ Use this directly now

      if (!data) {
        return res.status(400).json({ message: "Please provide all details." });
      }
      console.log(7);
      // check if user is a super admin or not
      if (companyCode != 0) {
        return res.status(403).json({
          message: "You can't create a new company. You are not a super admin.",
          error: true,
        });
      }
      console.log(8);
      if (!data) {
        return res.status(400).json({ message: "Please provide all details." });
      }
      console.log(9);
      // Formatting data
      const new_company = new Company({
        company_name: data.company_name,
        company_code: req.nextCompanyCode,
        company_address: data.company_address,
        GST_number: data.GST_number,
        bank_details: data.bank_details,
        branches: data.branches,
        logo_url: `/company-assets/${req.nextCompanyCode}/logo.png`,
        asset_folder_path: `/company-assets/${req.nextCompanyCode}`,
        category: data.category,
        location: {
          type: "Point",
          coordinates: data.location.coordinates,
        },
        radius_area: data.radius_area,
      });
      console.log(10);
      // Save the new company
      await new_company.save();

      // Insert new entry in company prefix table
      await CompanyPrefix.create({
        company_name: data.company_name,
        company_code: req.nextCompanyCode,
        company_prefix: data.company_prefix,
      });

      res.status(201).json({
        success: true,
        message: "Company created successfully",
        data: new_company,
      });
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ message: "Error creating new company", error: error.message });
  }
};

// module.exports.getAllEmployees = async (req, res, next) => {
//   try {
//     const { companyCode } = req.params;
//     let { limit = 10, skip = 0, status } = req.query;

//     limit = parseInt(limit);
//     skip = parseInt(skip);
//     status = status ? status.toLowerCase() : "active"; // default: active employees

//     const company = await Company.findOne({ company_code: companyCode });

//     if (!company) {
//       return res
//         .status(404)
//         .json({ success: false, message: "Company not found" });
//     }

//     // 1️⃣ COUNT TOTAL EMPLOYEES (no pagination)
//     const totalCount = await Employee.countDocuments({
//       company_id: company._id,
//       "official_details.employee_status": {
//         $regex: new RegExp(`^${status}$`, "i"),
//       },
//     });

//     // 2️⃣ GET PAGINATED EMPLOYEES
//     const employees = await Employee.find({
//       company_id: company._id,
//       "official_details.employee_status": {
//         $regex: new RegExp(`^${status}$`, "i"),
//       },
//     })
//       .skip(skip) // 👈 PAGINATION FIX
//       .limit(limit) // 👈 limit 10 per page
//       .lean();

//     res.status(200).json({
//       success: true,
//       limit,
//       skip,
//       status,
//       totalCount, // 👈 REQUIRED BY FRONTEND
//       employees, // only 10 employees
//     });
//   } catch (error) {
//     res.status(500).json({
//       success: false,
//       message: "Error fetching employees",
//       error: error.message,
//     });
//   }
// };

module.exports.getAllEmployees = async (req, res, next) => {
  try {
    const { companyCode } = req.params;
    let { status, search, previewLimit = 10, skip = 0} = req.query;

    status = status ? status.toLowerCase() : "active"; // default: active employees

    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found" });
    }

    // Build base query
    const query = {
      company_id: company._id,
      "official_details.employee_status": {
        $regex: new RegExp(`^${status}$`, "i"),
      },
    };
      // 👈 PAGINATION FIX
      

    // If search provided, add server-side filtering to avoid loading all employees
    if (search && String(search).trim() !== "") {
      const esc = String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(esc, "i");
      query.$or = [
        { employee_id: { $regex: regex } },
        { "employee_details.name": { $regex: regex } },
        { "employee_details.email": { $regex: regex } },
        { "official_details.department": { $regex: regex } },
        { "official_details.designation": { $regex: regex } },
        {"official_details.reporting_manager": { $regex: regex } },
      ];
    }

    // 1️⃣ COUNT matching documents
    const totalCount = await Employee.countDocuments(query);

    // 2️⃣ Return a small preview (limit) rather than all records to keep response light
    const preview = await Employee.find(query).skip(parseInt(skip)).limit(parseInt(previewLimit)).lean();

    res.status(200).json({
      success: true,
      status,
      limit: parseInt(previewLimit),
      skip: parseInt(skip),
      search: search || undefined,
      totalCount, // required by frontend
      employees: preview,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching employees",
      error: error.message,
    });
  }
};

const getTeamTree = async (companyId, managerName, visited) => {
  // Prevent infinite loop
  if (visited.has(managerName)) return [];
  visited.add(managerName);

  // Find employees whose reporting_manager = managerName
  const teamMembers = await Employee.find({
    company_id: companyId,
    "official_details.reporting_manager": managerName,
  }).lean();

  const result = [];

  for (const emp of teamMembers) {
    const empName = emp.employee_details.name; // name of subordinate

    // recursively fetch their subordinates
    const subTeam = await getTeamTree(companyId, empName, visited);

    result.push({
      employee_id: emp.employee_id,
      name: emp.employee_details.name,
      designation: emp.official_details.designation,
      department: emp.official_details.department,
      employee_status: emp.official_details.employee_status,
      subordinates: subTeam,
    });
  }

  return result;
};

module.exports.getReportingManagers = async (req, res) => {
  try {
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id; // CORRECT KEY

    if (!companyCode || !employeeId) {
      return res.status(400).json({
        success: false,
        message: "Missing companyCode or employeeId in cookies",
      });
    }

    // 1️⃣ Get company
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    // 2️⃣ Get the manager's details
    const manager = await Employee.findOne({
      company_id: company._id,
      employee_id: employeeId,
    });

    if (!manager) {
      return res.status(404).json({
        success: false,
        message: "Manager (current employee) not found",
      });
    }

    // Manager's NAME is used for matching
    const managerName = manager.employee_details.name;

    // 3️⃣ Build recursive team tree
    const visited = new Set(); // prevent loops
    const hierarchy = await getTeamTree(company._id, managerName, visited);

    return res.status(200).json({
      success: true,
      manager: {
        employee_id: manager.employee_id,
        name: manager.employee_details.name,
        designation: manager.official_details.designation,
      },
      team: hierarchy,
    });
  } catch (error) {
    console.error("ERR:", error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};

// Fetch attendance
const getAttendance = async (employeeId, companyCode, startDate, endDate) => {
  return Attendance.find({
    employee_Id: employeeId,
    // company_code: companyCode,
    // company_code: companyCode, 
    date: {
      $gte: startDate,
      $lte: endDate,
    },
  }).lean();
};

// Recursive team fetch
const getTeamWithAttendance = async (
  companyId,
  companyCode,
  managerName,
  visited,
  startDate,
  endDate,
) => {
  // Prevent infinite loop
  if (visited.has(managerName)) return [];
  visited.add(managerName);

  // Get employees reporting to this manager
  const reportees = await Employee.find({
    company_id: companyId,
    "official_details.reporting_manager": managerName,
  }).lean();

  const result = [];

  for (const emp of reportees) {
    const empName = emp.employee_details.name;

    // ⭐ Fetch attendance
    const attendance = await getAttendance(
      emp.employee_id,
      companyCode,
      startDate,
      endDate,
    );

    // ⭐ Get their sub-reportees
    const subTeam = await getTeamWithAttendance(
      companyId,
      companyCode,
      empName,
      visited,
      startDate,
      endDate,
    );

    result.push({
      employee_id: emp.employee_id,
      name: emp.employee_details.name,
      designation: emp.official_details.designation,
      department: emp.official_details.department,
      employee_status: emp.official_details.employee_status,
      attendance,
      subordinates: subTeam,
    });
  }

  return result;
};

// MAIN API
module.exports.getReporteesAttendance = async (req, res) => {
  try {
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;

    if (!companyCode || !employeeId) {
      return res.status(400).json({
        success: false,
        message: "Missing companyCode or employeeId in cookies",
      });
    }

    // Find company
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found" });
    }

    // Get manager details
    const manager = await Employee.findOne({
      company_id: company._id,
      employee_id: employeeId,
    });

    if (!manager) {
      return res
        .status(404)
        .json({ success: false, message: "Manager not found" });
    }

    const managerName = manager.employee_details.name;

    // ⭐ Date range handling
    let { startDate, endDate } = req.query;

    if (!startDate || !endDate) {
      // Default last 7 days
      endDate = new Date();
      startDate = new Date();
      startDate.setDate(endDate.getDate() - 7);
    }

    startDate = new Date(startDate);
    endDate = new Date(endDate);

    const visited = new Set();

    // ⭐ Only return REPORTIES (not manager)
    const reportees = await getTeamWithAttendance(
      company._id,
      companyCode,
      managerName,
      visited,
      startDate,
      endDate,
    );

    return res.status(200).json({
      success: true,
      manager_id: manager.employee_id,
      startDate,
      endDate,
      reportees,
     // full nested structure
    });
  } catch (err) {
    console.error("Error fetching reportees attendance:", err);
    return res.status(500).json({
      success: false,
      message: "Server Error",
      error: err.message,
    });
  }
};

module.exports.addNewEmployee = async (req, res) => {
  try {
    const { companyCode } = req.params;
    const { data } = req.body;
    console.log("data????", data);

    if (!data) {
      return res
        .status(400)
        .json({ success: false, errors: ["Employee details are required."] });
    }

    const fieldErrors = [];

    // ============================
    // 📌 Email Validator (with domain check)
    // ============================
    function isValidDomainEmail(email) {
      const domainPattern = /^[^\s@]+@[^\s@]+\.(com|in|org|net)$/i;
      return domainPattern.test(email);
    }

    if (!validator.isEmail(data.email) || !isValidDomainEmail(data.email)) {
      fieldErrors.push("Invalid official email format.");
    }

    if (
      data.personal_email &&
      (!validator.isEmail(data.personal_email) ||
        !isValidDomainEmail(data.personal_email))
    ) {
      fieldErrors.push("Invalid personal email format.");
    }

    // ============================
    // 📌 Password Validation
    // ============================
    if (
      !validator.isStrongPassword(data.password, {
        minLength: 8,
        minLowercase: 1,
        minUppercase: 1,
        minNumbers: 1,
        minSymbols: 1,
      })
    ) {
      fieldErrors.push(
        "Password must be strong: min 8 chars, 1 uppercase, 1 number, 1 symbol.",
      );
    }

    // ============================
    // 📌 Contact Validation
    // ============================
    if (!/^\d{10}$/.test(String(data.contact))) {
      fieldErrors.push("Contact number must be exactly 10 digits.");
    }

    // ============================
    // 📌 Age Validation (18+)
    // ============================
    const dob = new Date(data.date_of_birth);
    const joiningDate = new Date(data.joining_date);

    if (isNaN(dob)) fieldErrors.push("Invalid or missing Date of Birth.");
    if (isNaN(joiningDate))
      fieldErrors.push("Invalid or missing Joining Date.");

    if (!isNaN(dob) && !isNaN(joiningDate)) {
      const age = joiningDate.getFullYear() - dob.getFullYear();
      const birthdayPassed =
        joiningDate.getMonth() > dob.getMonth() ||
        (joiningDate.getMonth() === dob.getMonth() &&
          joiningDate.getDate() >= dob.getDate());

      if (age < 18 || (age === 18 && !birthdayPassed)) {
        fieldErrors.push("Employee must be at least 18 years old at joining.");
      }
    }

    // If any validation failed early → return
    if (fieldErrors.length > 0) {
      return res.status(400).json({ success: false, errors: fieldErrors });
    }

    // ============================
    // 📌 Find company
    // ============================
    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res
        .status(404)
        .json({ success: false, errors: ["Company not found."] });
    }

    // ============================
    // 📌 Duplicate check
    // ============================
    const duplicateFields = new Set();
    const existingEmployees = await Employee.find({
      company_id: company._id,
    });

    const normalize = (v) =>
      String(v || "")
        .replace(/\s+/g, "")
        .trim();

    existingEmployees.forEach((emp) => {
      if (data.employee_id && emp.employee_id === data.employee_id)
        duplicateFields.add("Employee ID");

      if (data.email && emp.employee_details?.email === data.email)
        duplicateFields.add("Email");

      if (
        data.contact &&
        String(emp.employee_details?.contact) === String(data.contact)
      )
        duplicateFields.add("Contact");

      if (
        data.personal_email &&
        emp.personal_details?.personal_email === data.personal_email
      )
        duplicateFields.add("Personal Email");

      if (data.pan && emp.personal_details?.pan === data.pan)
        duplicateFields.add("PAN");

      if (
        data.aadharcard &&
        normalize(emp.personal_details?.aadharcard) ===
          normalize(data.aadharcard)
      )
        duplicateFields.add("Aadharcard");

      if (
        data.account_details?.pf_number &&
        normalize(emp.account_details?.pf_number) ===
          normalize(data.account_details.pf_number)
      )
        duplicateFields.add("PF Number");

      if (
        data.account_details?.esi_number &&
        emp.account_details?.esi_number === data.account_details.esi_number
      )
        duplicateFields.add("ESI Number");
    });

    if (duplicateFields.size > 0) {
      return res.status(409).json({
        success: false,
        errors: [
          `Duplicate values found: ${Array.from(duplicateFields).join(", ")}`,
        ],
      });
    }

    // ============================
    // 📌 Weekly Holiday Validation
    // ============================
    let rule = null;
    console.log("data.weekly_holiday_rule", data.weekly_off_rule_id);
    if (!data.weekly_off_rule_id) {
      fieldErrors.push("Weekly holiday rule is required.");
    } else {
      rule = await WeeklyHolidays.findById(data.weekly_off_rule_id);
      console.log("rule", rule);

      if (!rule) {
        fieldErrors.push("Invalid weekly holiday rule.");
      } else if (!rule.effectiveRules || rule.effectiveRules.length === 0) {
        fieldErrors.push(
          "Weekly holiday rule must have at least 1 weekly off day.",
        );
      }
    }

    if (fieldErrors.length > 0) {
      return res.status(400).json({ success: false, errors: fieldErrors });
    }

    const weeklyOffArr = rule.effectiveRules.map((r) => ({
      day_off: r.day,
      weekNumbers: r.weekNumbers,
      offType: r.offType,
    }));
    console.log("weeklyOffArr", weeklyOffArr);

    // ============================
    // 📌 Password Hash
    // ============================
    const hashedPassword = await bcrypt.hash(data.password, 12);

    // ============================
    // 📌 Employee Prefix Validation
    // ============================
    const prefixData = await CompanyPrefix.findOne({
      company_code: companyCode,
    });

    if (!prefixData) {
      return res
        .status(404)
        .json({ success: false, errors: ["Company prefix not found"] });
    }

    const prefix = prefixData.company_prefix;

    if (data.employee_id) {
      const [empPrefix] = data.employee_id.split("-");

      if (empPrefix !== prefix) {
        return res.status(400).json({
          success: false,
          errors: [
            `Employee ID prefix mismatch: Expected '${prefix}-XXXX' but got '${data.employee_id}'`,
          ],
        });
      }
    }

    // ============================
    // 📌 Create employee
    // ============================
    const newEmployee = new Employee({
      company_id: company._id,
      employee_id: data.employee_id,
      employee_type: data.employee_type,
      group_id: data.group_id || null,
      password: hashedPassword,
      joining_date: data.joining_date,

      employee_details: {
        name: data.name,
        gender: data.gender,
        contact: data.contact,
        email: data.email,
      },

      personal_details: {
        pan: data.pan,
        aadharcard: data.aadharcard,
        personal_email: data.personal_email,
        date_of_birth: data.date_of_birth,
      },

      current_address: data.current_address,
      permanent_address: data.permanent_address,

      other_details: {
        marital_status: data.marital_status,
        passport: data.passport,
        father_name: data.father_name,
        mother_name: data.mother_name,
        blood_group: data.blood_group,
      },

      official_details: {
        role: data.role,
        designation: data.designation,
        department: data.department,
        reporting_manager: data.reporting_manager,
        direct_reportees: data.direct_reportees,
        employee_status: data.employee_status,
        payroll_type: data.payroll_type,
        leave_template: data.leave_template,
      },

      account_details: {
        bank_details: {
          account_number: data.account_details?.bank_details?.account_number,
          bank_name: data.account_details?.bank_details?.bank_name,
          ifsc_code: data.account_details?.bank_details?.ifsc_code,
          branch_name: data.account_details?.bank_details?.branch_name,
        },
        esi_number: data.account_details?.esi_number,
        pf_number: data.account_details?.pf_number,
        entitled_to_eps:data?.account_details?.entitled_to_eps,
        restricted_basic_for_pf_calculation:data?.account_details?.restricted_basic_for_pf_calculation
      },

      insurance_details: {
        insurance_number: data.insurance_number,
        insurance_company: data.insurance_company,
        ins_start_date: data.ins_start_date,
        ins_end_date: data.ins_end_date,
      },

      job_roles: [data.job_roles],
      weekly_off: weeklyOffArr,
      weekly_off_rule_id: data.weekly_off_rule_id,
      weekly_off_rule_name: rule.ruleName,
      verifyLocation: data.verifyLocation,
      created_at: new Date(),
    });

    const savedEmployee = await newEmployee.save();

    // Add employee to company list
    company.employees.push(savedEmployee._id);
    await company.save();

    // ============================
    // 📌 Email Mapping (safe create)
    // ============================
    const existingEmailMap = await EmailToCompanyCodeMapping.findOne({
      email: data.email.toLowerCase(),
    });

    if (!existingEmailMap) {
      await EmailToCompanyCodeMapping.create({
        email: data.email.toLowerCase(),
        company: company._id,
        company_code: company.company_code,
      });
    }

    // ============================
    // 📌 EmployeeID → Name Mapping
    // ============================
    const empIdMap = await EmployeeIdToNameMapping.findOne({
      employee_id: data.employee_id,
    });

    if (!empIdMap) {
      await EmployeeIdToNameMapping.create({
        employee_id: data.employee_id,
        name: data.name,
        email: data.email,
        company: company._id,
        company_code: company.company_code,
      });
    }

    // ============================
    // 📌 Send login email
    // ============================
    if (data.email) {
      await sendLoginCredentials(
        data.personal_email,
        data.email,
        data.password,
        data.employee_id,
        company.company_name,
        data.name,
      );
    }

    return res.status(201).json({
      success: true,
      message: "Employee added successfully.",
      data: savedEmployee,
    });
  } catch (error) {
    console.error("Error adding employee:", error);

    if (error.name === "ValidationError" || error.name === "CastError") {
      const messages = [];
      for (const key in error.errors) {
        const err = error.errors[key];
        messages.push(err.message || `Invalid field: ${key}`);
      }
      return res.status(400).json({ success: false, errors: messages });
    }

    return res.status(500).json({
      success: false,
      message: "An error occurred while creating the user.",
      error: error.message,
    });
  }
};
module.exports.editEmployeeData = async (req, res) => {
  try {
    const { companyCode, employeeId } = req.params;
    const data = req.body;

    if (!data) {
      return res.status(400).json({
        success: false,
        errors: ["Employee details are required."],
      });
    }

    const {
      employee_details,
      personal_details,
      other_details,
      official_details,
      account_details,
      insurance_details,
      job_roles,
      joining_date,
      employee_type,
    } = data;
    console.log("official_details", official_details);
    const errors = [];

    // Basic validations

    if (!employeeId || employeeId.toString().trim() === "") {
      errors.push("Employee ID is required.");
    }
    if (!employee_details?.name?.trim()) errors.push("Name is required.");
    if (!employee_details?.email?.trim()) {
      errors.push("Official email is required.");
    } else if (!validator.isEmail(employee_details.email)) {
      errors.push("Invalid official email format.");
    }
    if (
      employee_details?.contact &&
      !/^\d{10}$/.test(employee_details.contact)
    ) {
      errors.push("Contact number must be exactly 10 digits.");
    }
    if (!joining_date) errors.push("Joining Date is required.");
    if (!personal_details?.date_of_birth)
      errors.push("Date of Birth is required.");
    if (!official_details?.employee_status?.trim())
      errors.push("Employee status is required.");
    if (!employee_type?.trim()) errors.push("Employee type is required.");
    if (!other_details?.marital_status?.trim())
      errors.push("Marital status is required.");

    if (
      personal_details?.personal_email &&
      !validator.isEmail(personal_details.personal_email)
    ) {
      errors.push("Invalid personal email format.");
    }

    // Age validation
    const dob = new Date(personal_details?.date_of_birth);
    const joining = new Date(joining_date);
    const age = joining.getFullYear() - dob.getFullYear();
    const bdayPassed =
      joining.getMonth() > dob.getMonth() ||
      (joining.getMonth() === dob.getMonth() &&
        joining.getDate() >= dob.getDate());
    if (age < 18 || (age === 18 && !bdayPassed)) {
      errors.push("Employee must be at least 18 years old at joining.");
    }

    if (errors.length) return res.status(400).json({ success: false, errors });

    // Find company and employee
    const company = await Company.findOne({ company_code: companyCode });
    if (!company)
      return res
        .status(404)
        .json({ success: false, errors: ["Company not found."] });

    const employees = await Employee.find({ company_id: company._id }).lean();
    const employeeIndex = employees.findIndex(
      (emp) => String(emp.employee_id) === String(employeeId),
    );

    if (employeeIndex === -1) {
      return res
        .status(404)
        .json({ success: false, errors: ["Employee not found."] });
    }

    const employee = employees[employeeIndex];

    // Duplicate checks
    const duplicateFields = new Set();
    employees.forEach((emp) => {
      if (emp.employee_id === employeeId) return;

      if (
        employee_details?.email &&
        emp.employee_details?.email === employee_details?.email
      )
        duplicateFields.add("Email");

      if (
        employee_details?.contact &&
        String(emp.employee_details?.contact) ===
          String(employee_details?.contact)
      )
        duplicateFields.add("Contact");

      if (
        personal_details?.personal_email &&
        emp.personal_details?.personal_email ===
          personal_details?.personal_email
      )
        duplicateFields.add("Personal Email");

      if (
        personal_details?.pan &&
        emp.personal_details?.pan === personal_details?.pan
      )
        duplicateFields.add("PAN");

      if (
        personal_details?.aadharcard &&
        String(emp.personal_details?.aadharcard) ===
          String(personal_details?.aadharcard)
      )
        duplicateFields.add("Aadharcard");

      if (
        account_details?.pf_number &&
        emp.account_details?.pf_number === account_details?.pf_number
      )
        duplicateFields.add("PF Number");

      if (
        account_details?.esi_number &&
        emp.account_details?.esi_number === account_details?.esi_number
      )
        duplicateFields.add("ESI Number");
    });

    if (duplicateFields.size > 0) {
      return res.status(409).json({
        success: false,
        errors: [
          `Duplicate values found: ${Array.from(duplicateFields).join(", ")}`,
        ],
      });
    }
    const company_id = employee.company_id;
    // Handle Email Mapping
    const oldEmail = employee.employee_details.email.toLowerCase();
    const newEmail = employee_details.email.toLowerCase();
    const oldName = employee.employee_details.name;
    const newName = employee_details.name;

    // Update name mapping if name changed
    if (oldName !== newName) {
      await EmployeeIdToNameMapping.updateOne(
        { employee_id: employeeId },
        { $set: { name: newName } },
      );
    }
    if (oldEmail !== newEmail) {
      const existing = await EmailToCompanyCodeMapping.findOne({
        email: newEmail,
      });

      if (existing) {
        return res.status(409).json({
          success: false,
          errors: [`Email '${newEmail}' is already mapped.`],
        });
      }
      await EmailToCompanyCodeMapping.deleteOne({ email: oldEmail });
      await EmailToCompanyCodeMapping.create({
        email: newEmail,
        company_code: companyCode,
        company: company_id,
      });
      await EmployeeIdToNameMapping.updateOne(
        { employee_id: employeeId },
        { $set: { email: newEmail } },
      );
    }

    // Weekly Off Rule
    let weeklyOffArr = employee.weekly_off || [];
    // const ruleId = official_details?.weekly_holiday_rule;
    const ruleId = official_details?.weekly_off_rule_id;
    console.log("ruleId", ruleId);
    let ruleName;
    if (ruleId) {
      const rule = await WeeklyHolidays.findById(ruleId);
      console.log("rule", rule);
      ruleName = rule.ruleName;
      if (rule?.effectiveRules?.length) {
        weeklyOffArr = rule.effectiveRules.map((r) => ({
          day_off: r.day,
          weekNumbers: r.weekNumbers,
          offType: r.offType,
        }));
      }
    }
    console.log("ruleName", ruleName);

    // Leave Template
    let leaveTemplateLeaves = employee.official_details.leaves || [];
    let leaveTemplateName = employee.official_details.leave_template_name;
    const leaveTemplateId = official_details?.leave_template;
    if (leaveTemplateId) {
      const leaveTemplate = await LeaveTemplate.findById(leaveTemplateId);
      if (leaveTemplate) {
        leaveTemplateLeaves = leaveTemplate.leaves || [];
        leaveTemplateName = leaveTemplate.name || leaveTemplateName;
      }
    }

    // Construct updated employee
    const updatedEmployee = {
      ...employee,
      employee_type: employee_type || employee.employee_type,
      group_id: data.group_id || employee.group_id,
      joining_date: joining_date || employee.joining_date,

      employee_details: {
        ...employee.employee_details,
        ...employee_details,
        email: employee_details.email.trim(),
        contact: employee_details.contact,
      },

      personal_details: {
        ...employee.personal_details,
        ...personal_details,
      },

      other_details: {
        ...employee.other_details,
        ...other_details,
      },

      official_details: {
        ...employee.official_details,
        ...official_details,
        weekly_holiday_rule:
          ruleId || employee.official_details.weekly_off_rule_name,
        leave_template:
          leaveTemplateId ?? employee.official_details.leave_template,
        leave_template_name: leaveTemplateName,
        leaves: leaveTemplateLeaves,
      },

      account_details: {
        ...employee.account_details,
        ...account_details,
        bank_details: {
          ...(employee.account_details?.bank_details || {}),
          ...(account_details?.bank_details || {}),
        },
      },

      insurance_details: {
        ...employee.insurance_details,
        ...insurance_details,
      },

      current_address: {
        ...employee.current_address,
        ...data.current_address,
      },
      permanent_address: {
        ...employee.permanent_address,
        ...data.permanent_address,
      },

      job_roles: Array.isArray(job_roles) ? job_roles : employee.job_roles,
      weekly_off: weeklyOffArr,
      weekly_off_rule_id: ruleId,
      weekly_off_rule_name: ruleName,
    };

    // ✅ Update employee in Employee collection (instead of company.save())
    // await Employee.updateOne(
    //   { employee_id: employeeId, company_id: company._id },
    //   { $set: updatedEmployee }
    // );
    const employeeDoc = await Employee.findOne({
      employee_id: employeeId,
      company_id: company._id,
    });

    if (!employeeDoc) {
      return res
        .status(404)
        .json({ success: false, errors: ["Employee not found."] });
    }

    // merge fields
    Object.assign(employeeDoc, updatedEmployee);

    // this will trigger all schema validations
    await employeeDoc.save();

    // ✅ Fetch the updated record to return
    const refreshedEmployee = await Employee.findOne({
      employee_id: employeeId,
      company_id: company._id,
    });

    return res.status(200).json({
      success: true,
      message: "Employee details updated successfully",
      employee: refreshedEmployee,
    });
  } catch (error) {
    console.error("Error updating employee:", error);

    if (error.name === "ValidationError" || error.name === "CastError") {
      const messages = Object.values(error.errors).map((err) => err.message);
      return res.status(400).json({ success: false, errors: messages });
    }

    return res.status(500).json({
      success: false,
      errors: ["An unexpected error occurred.", error.message],
    });
  }
};

module.exports.fetchEmployeesNames = async (req, res, next) => {
  try {
    const { companyCode } = req.params;

    // Find the company by companyCode
    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res.status(404).json({
        message: "Company not found",
        success: false,
      });
    }

    // Extract the employees
    const employeesList = company.employees.map((employee) => ({
      name: employee.employee_details.name,
      employee_id: employee.employee_id,
    }));

    res.status(200).json({
      message: "Employees names fetched successfully",
      success: true,
      data: employeesList,
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ error: "An error occurred while fetching employees names" });
  }
};

module.exports.getParticularEmployee = async (req, res, next) => {
  try {
    const { companyCode, employeeId } = req.params;

    // Find the company by companyCode
    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res.status(404).json({
        message: "Company not found",
        success: false,
      });
    }

    const employee = await Employee.findOne({
      // company_id: company._id,
      employee_id: employeeId,
    }).lean();

    if (!employee) {
      return res.status(404).json({
        message: "Employee not found",
        success: false,
      });
    }

    res.status(200).json({
      message: "Employee details fetched successfully",
      success: true,
      data: employee,
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ error: "An error occurred while fetching employee details" });
  }
};

module.exports.getParticularEmployeePersonalDetails = async (
  req,
  res,
  next,
) => {
  try {
    const companyCode = req.cookies.companyCode;
    const employeeId = req.cookies.employee_id;
    // Find the company by companyCode
    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res.status(404).json({
        message: "Company not found",
        success: false,
      });
    }

    // Find the employee within the company's employees array
    // const employee = company.employees.find(
    //   (emp) => emp.employee_id === employeeId
    // );
    const employee = await Employee.findOne({
      // company_id: company._id,
      employee_id: employeeId,
    }).lean();

    if (!employee) {
      return res.status(404).json({
        message: "Employee not found",
        success: false,
      });
    }

    res.status(200).json({
      message: "Employee details fetched successfully",
      success: true,
      data: employee,
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ error: "An error occurred while fetching employee details" });
  }
};

module.exports.getCompanyPrefix = async (req, res, next) => {
  try {
    const result = await CompanyPrefix.find({});

    res.status(200).json({
      message: "Data fetched successfully",
      success: true,
      data: result,
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ error: "An error occurred while fetching details" });
  }
};
module.exports.getCompanyName = async (req, res) => {
  try {
    const { companyCode } = req.params;
    console.log("compnaycode", companyCode);

    const company = await Company.findOne({
      company_code: Number(companyCode),
    }).lean();

    const companyName = company.company_name;

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "compnay not found ",
      });
    }

    res.status(200).json({
      success: true,
      message: "company name fetched sucesfully",
      data: companyName,
    });
  } catch (error) {
    res.status(500).json({
      error: "Compnay not found",
    });
  }
};
module.exports.generateEmployeeID = async (req, res, next) => {
  try {
    const { companyCode } = req.params;

    // 🔍 Find the company prefix first
    const companyPrefixData = await CompanyPrefix.findOne({
      company_code: companyCode,
    });

    if (!companyPrefixData) {
      return res.status(404).json({
        success: false,
        message: "Company prefix not found",
      });
    }

    // 🔍 Find company
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    // 🔍 Find the last employee (sorted by employee_id in descending order)
    const lastEmployee = await Employee.findOne({ company_id: company._id })
      .sort({ _id: -1 })
      .lean();

    const companyPrefixCode = companyPrefixData.company_prefix;

    let newId;

    if (lastEmployee && lastEmployee.employee_id) {
      // Example: EMP-0005 → extract 5 and increment
      const lastIdNum = parseInt(lastEmployee.employee_id.split("-")[1], 10);
      newId = `${companyPrefixCode}-${(lastIdNum + 1)
        .toString()
        .padStart(4, "0")}`;
    } else {
      // First employee case
      newId = `${companyPrefixCode}-0001`;
    }

    return res.status(200).json({
      success: true,
      new_id: newId,
    });
  } catch (error) {
    console.error("Error generating employee ID:", error);
    return res.status(500).json({
      success: false,
      error: "An error occurred while creating new ID.",
    });
  }
};

module.exports.checkEmployeIdExist = async (req, res, next) => {
  try {
    const { companyCode, employeeId } = req.params;
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({
        message: "Company not found",
        success: false,
      });
    }

    // const exists = company.employees.some(
    //   (emp) => emp.employee_id === employeeId
    // );
    const employee = await Employee.findOne({
      company_id: company._id,
      employee_id: employeeId,
    });
    const exists = !!employee;

    return res.status(200).json({ exists });
  } catch (error) {
    console.error("Error checking employee ID:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
};

module.exports.getEmployeeinBulk = async (req, res, next) => {
  try {
    const { companyCode } = req.params;
    const filePath = req.file.path;
    // Read Excel file
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const worksheet = workbook.getWorksheet(1);

    // Find the company
    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    // Get headers
    const headers = worksheet.getRow(1).values.slice(1);

    const newEmployees = [];
    const errors = [];

    // Process rows
    for (let i = 2; i <= worksheet.rowCount; i++) {
      const row = worksheet.getRow(i);
      const employeeData = {};

      headers.forEach((header, index) => {
        employeeData[header.toLowerCase().replace(/\s+/g, "_")] = row.getCell(
          index + 1,
        ).value;
      });

      // Validate employee data
      if (!validator.isEmail(employeeData.email)) {
        errors.push(`Row ${i}: Invalid email format`);
        continue;
      }

      if (
        !validator.isMobilePhone(`${employeeData.contact}`, "any", {
          strictMode: false,
        })
      ) {
        errors.push(`Row ${i}: Invalid contact number`);
        continue;
      }

      // Check if employee already exists
      const employeeExists = company.employees.some(
        (emp) =>
          emp.employee_details.email.toLowerCase() ===
            employeeData.email.toLowerCase() ||
          emp.employee_id === employeeData.employee_id,
      );

      if (employeeExists) {
        errors.push(`Row ${i}: Employee with this email or ID already exists`);
        continue;
      }

      // Create new employee object
      const newEmployee = {
        employee_id: employeeData.employee_id,
        employee_type: employeeData.employee_type,
        group_id: employeeData.group_id,
        employee_details: {
          name: employeeData.name,
          gender: employeeData.gender,
          contact: employeeData.contact,
          email: employeeData.email,
        },
        password: await bcrypt.hash(
          employeeData.password || "defaultPassword123",
          12,
        ),
        personal_details: {
          pan: employeeData.pan,
          aadharcard: employeeData.aadharcard,
          personal_email: employeeData.personal_email,
          date_of_birth: employeeData.date_of_birth,
        },
        current_address: {
          state: employeeData.temp_state,
          city: employeeData.temp_city,
          pin_code: employeeData.temp_pin_code,
          address_line_1: employeeData.temp_address_line_1,
          address_line_2: employeeData.temp_address_line_2,
        },
        permanent_address: {
          state: employeeData.perm_state,
          city: employeeData.perm_city,
          pin_code: employeeData.perm_pin_code,
          address_line1: employeeData.perm_address_line_1,
          address_line2: employeeData.perm_address_line_2,
        },
        other_details: {
          marital_status: employeeData.marital_status,
          passport: employeeData.passport,
          father_name: employeeData.father_name,
          mother_name: employeeData.mother_name,
          blood_group: employeeData.blood_group,
        },
        official_details: {
          role: employeeData.role,
          designation: employeeData.designation,
          department: employeeData.department,
          reporting_manager: employeeData.reporting_manager,
          joining_date: employeeData.joining_date,
          employee_status: employeeData.employee_status,
          payroll_type: employeeData.payroll_type,
        },
        account_details: {
          bank_details: {
            account_name: employeeData.account_name,
            account_number: employeeData.account_number,
            ifsc_code: employeeData.ifsc_code,
          },
          esi_number: employeeData.esi_number,
          pf_number: employeeData.pf_number,
        },
        created_at: new Date(),
      };

      newEmployees.push(newEmployee);
    }

    company.employees.push(...newEmployees);
    await company.save();

    for (const employee of newEmployees) {
      await EmailToCompanyCodeMapping.create({
        email: employee.employee_details.email.toLowerCase(),
        companyCode: companyCode,
      });

      await EmployeeIdToNameMapping.create({
        employee_id: employee.employee_id,
        name: employee.employee_details.name,
        email: employee.employee_details.email,
        companyCode: companyCode,
      });
    }

    res.status(200).json({
      success: true,
      message: `${newEmployees.length} employees added successfully`,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ error: "An error occurred while processing employee data" });
  }
};
