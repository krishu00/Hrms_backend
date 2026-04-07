const Company = require("../models/CompanyModel");
const EmailToCompanyCodeMapping = require("../models/EmailToCompanyCodeMapping");
const bcrypt = require("bcryptjs");
const { createPrivateToken } = require("../util/PrivateToken");
const nodemailer = require("nodemailer");
const { sendPasswordResetLink } = require("../mail templates/loginCredentials");
const UserToken = require("../models/UserTokenModel");
const jwt = require("jsonwebtoken");
const { verifyPrivateToken } = require("../util/PrivateToken");
const Employee = require("../models/Employee");
require("dotenv").config();

// module.exports.login = async (req, res, next) => {
//   try {
//     const { email, password, platform, fcmToken } = req.body;
//     console.log(email, password, platform, "fcmToken:", fcmToken);

//     if (!email || !password) {
//       return res.status(400).json({ message: "All fields are required" });
//     }
//     console.log(1);

//     // Detect if login input is email or mobile number
//     const isEmail = /\S+@\S+\.\S+/.test(email);
//     const isMobile = /^[0-9]{10}$/.test(email); // assuming 10-digit mobile number
//     console.log(2);

//     if (!isEmail && !isMobile) {
//       return res.status(400).json({
//         message: "Please enter a valid email or 10-digit mobile number",
//       });
//     }
//     console.log(3);

//     // 🏢 Step 1: Get company based on mapping or contact
//     let mapping, company;
//     console.log(4);

//     if (isEmail) {
//       mapping = await EmailToCompanyCodeMapping.findOne({
//         email: email.toLowerCase(),
//       }).lean();
//       // console.log(mapping);

//       if (!mapping) {
//         return res.status(401).json({ message: "Incorrect email or password" });
//       }
//       //       const {companyCode}= mapping
//       // console.log("companyCode",companyCode);
//       // console.log("Raw companyCode from mapping:", mapping.companyCode, typeof mapping);
//       console.log("mapping:", mapping);
//       const companyCode = Number(mapping.companyCode); // convert to number if needed
//       console.log("companyCode:", companyCode, typeof companyCode);
//       // company = await Company.findOne({
//       //   company_code: mapping.companyCode,
//       // });
//       company = await Company.findOne({
//         company_code: companyCode,
//       });
//       console.log(
//         " companyCode :",
//         mapping.company_code,
//         typeof mapping.company_code
//       );

//       console.log(company, "company");
//     } else {
//       // If login via mobile number → find company directly
//       // company = await Company.findOne({
//       //   "employees.employee_details.contact": email,
//       // });
//     }
//     console.log(7);

//     if (!company) {
//       return res.status(404).json({ message: "Company not found" });
//     }
//     console.log(8);

//     // 👇 Step 2: Find employee inside company
//     // const employee = company.employees.find((emp) =>
//     //   isEmail
//     //     ? emp.employee_details.email.toLowerCase() === email.toLowerCase()
//     //     : emp.employee_details.contact?.toString() === email
//     // );
//     // Now find the employee in the Employee collection
//     const employee = await Employee.findOne({
//       company_id: company._id,
//       ...(isEmail
//         ? { "employee_details.email": email.toLowerCase() }
//         : { "employee_details.contact": Number(email) }),
//     });
//     console.log(9);

//     if (!employee) {
//       return res.status(401).json({ message: "Incorrect credentials" });
//     }
//     console.log(10);

//     // 🚫 Check for inactive employees
//     if (employee.official_details.employee_status === "Inactive") {
//       return res.status(403).json({
//         message:
//           "Your credentials are no more active. Please contact the HR team.",
//       });
//     }
//     console.log(11);

//     // 🔐 Verify password
//     const isPasswordValid = await bcrypt.compare(password, employee.password);
//     if (!isPasswordValid) {
//       return res.status(401).json({ message: "Incorrect email or password" });
//     }
//     console.log(12);

//     // 🧩 Step 3: Prepare data
//     const roles = employee.job_roles;
//     const companyCode = mapping ? mapping.companyCode : company.company_code;
//     console.log(13);

//     const token = createPrivateToken(
//       employee._id,
//       companyCode,
//       employee.employee_id,
//       employee.job_roles,
//       employee.employee_details.email
//     );
//     console.log(14);

//     // 🔁 Step 4: Handle first-time login
//     if (employee.firstTimeLogin) {
//       employee.firstTimeLogin = false;
//       await company.save();

//       res.cookie("token", token, {
//         httpOnly: true,
//         maxAge: 72 * 60 * 60 * 1000,
//       });

//       return res.status(200).json({
//         message: "First time login, password change required.",
//         firstTimeLogin: true,
//         success: true,
//         employee: {
//           email: employee.employee_details.email,
//           employee_id: employee.employee_id,
//           company_code: companyCode,
//           job_roles: roles,
//           verifyLocation: employee.verifyLocation,
//         },
//       });
//     }
//     console.log(15);

//     // 🍪 Step 5: Set cookies for session
//     res.cookie("token", token, {
//       withCredentials: true,
//       httpOnly: true,
//       maxAge: 72 * 60 * 60 * 1000,
//     });

//     res.cookie("employee_id", employee.employee_id, {
//       maxAge: 72 * 60 * 60 * 1000,
//     });

//     res.cookie("companyCode", companyCode, {
//       maxAge: 72 * 60 * 60 * 1000,
//     });

//     res.cookie("platform", platform, {
//       maxAge: 72 * 60 * 60 * 1000,
//     });

//     // 💾 Step 6: Store / update FCM token
//     if (fcmToken) {
//       await UserToken.findOneAndUpdate(
//         { userId: employee.employee_id, token: fcmToken },
//         { platform, companyCode, lastUpdated: new Date() },
//         { upsert: true, new: true }
//       );
//     }

//     // ✅ Step 7: Final response
//     res.status(201).json({
//       message: "Employee logged in successfully",
//       success: true,
//       employee: {
//         email: employee.employee_details.email,
//         employee_id: employee.employee_id,
//         company_code: companyCode,
//         token,
//         job_roles: roles,
//         firstTimeLogin: employee.firstTimeLogin,
//         verifyLocation: employee.verifyLocation,
//       },
//     });

//     next();
//   } catch (error) {
//     console.error("Login Error:", error);
//     res.status(500).json({ message: "Internal server error" });
//   }
// };

module.exports.login = async (req, res, next) => {
  try {
    const { email, password, platform, fcmToken } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    const isEmail = /\S+@\S+\.\S+/.test(email);
    const isMobile = /^[0-9]{10}$/.test(email);

    if (!isEmail && !isMobile) {
      return res.status(400).json({
        message: "Please enter a valid email or 10-digit mobile number",
      });
    }

    // Step 1: Find the company code
    let company;
    let companyCode;

    if (isEmail) {
      const mapping = await EmailToCompanyCodeMapping.findOne({
        email: email.toLowerCase(),
      }).lean();
      if (!mapping) {
        return res.status(401).json({ message: "Incorrect email or password" });
      }
      companyCode = Number(mapping.companyCode ||mapping.company_code); // convert to number if needed
      company = await Company.findOne({ company_code: companyCode });
    } else {
      // Login via mobile → find employee first
      const employee = await Employee.findOne({
        "employee_details.contact": Number(email),
      }).lean();

      if (!employee) {
        return res.status(401).json({ message: "Incorrect credentials" });
      }

      company = await Company.findById(employee.company_id);
      companyCode = company.company_code;
    }

    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    // Step 2: Find the employee
    const employee = await Employee.findOne({
      company_id: company._id,
      ...(isEmail
        ? { "employee_details.email": email.toLowerCase() }
        : { "employee_details.contact": Number(email) }),
    });

    if (!employee) {
      return res.status(401).json({ message: "Incorrect credentials" });
    }

    if (employee.official_details.employee_status === "Inactive") {
      return res.status(403).json({
        message:
          "Your credentials are no more active. Please contact the HR team.",
      });
    }

    // Step 3: Verify password
    const isPasswordValid = await bcrypt.compare(password, employee.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: "Incorrect email or password" });
    }

    // Step 4: Create JWT token
    const token = createPrivateToken(
      employee._id,
      companyCode,
      employee.employee_id,
      employee.job_roles,
      employee.employee_details.email
    );

    // Step 5: Handle first-time login
    if (employee.firstTimeLogin) {
      employee.firstTimeLogin = false;
      await employee.save(); // update employee instead of company

      res.cookie("token", token, {
        httpOnly: true,
        maxAge: 72 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        message: "First time login, password change required.",
        firstTimeLogin: true,
        success: true,
        employee: {
          email: employee.employee_details.email,
          employee_id: employee.employee_id,
          company_code: companyCode,
          job_roles: employee.job_roles,
          verifyLocation: employee.verifyLocation,
        },
      });
    }

    // Step 6: Set cookies
    res.cookie("token", token, {
      withCredentials: true,
      httpOnly: true,
      maxAge: 72 * 60 * 60 * 1000,
    });
    res.cookie("employee_id", employee.employee_id, {
      maxAge: 72 * 60 * 60 * 1000,
    });
    res.cookie("companyCode", companyCode, { maxAge: 72 * 60 * 60 * 1000 });
    res.cookie("platform", platform, { maxAge: 72 * 60 * 60 * 1000 });

    // Step 7: Update FCM token
    if (fcmToken) {
      await UserToken.findOneAndUpdate(
        { userId: employee.employee_id, token: fcmToken },
        { platform, companyCode, lastUpdated: new Date() },
        { upsert: true, new: true }
      );
    }

    // Step 8: Final response
    res.status(200).json({
      message: "Employee logged in successfully",
      success: true,
      employee: {
        email: employee.employee_details.email,
        employee_id: employee.employee_id,
        company_code: companyCode,
        token,
        job_roles: employee.job_roles,
        firstTimeLogin: employee.firstTimeLogin,
        verifyLocation: employee.verifyLocation,
      },
    });

    next();
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// module.exports.logout = async (req, res, next) => {
//   try {
//     const { userId, fcmToken } = req.body; // pass userId and FCM token from app

//     // Remove the FCM token from database
//     if (userId && fcmToken) {
//       await UserToken.deleteOne({ userId, token: fcmToken });
//     }

//     // Clear cookies
//     res.clearCookie("token", { httpOnly: true, sameSite: "Strict" });
//     res.clearCookie("employee_id", { sameSite: "Strict" });
//     res.clearCookie("companyCode", { sameSite: "Strict" });

//     res.status(200).json({
//       message: "Logout successful",
//       success: true,
//     });

//     next();
//   } catch (error) {
//     console.error("Logout error:", error);
//     res.status(500).json({ message: "Internal server error" });
//   }
// };
module.exports.logout = async (req, res, next) => {
  try {
    const { userId, fcmToken } = req.body; // pass userId and FCM token from app

    // Remove the FCM token from database
    if (userId) {
      if (fcmToken) {
        // Remove specific token
        await UserToken.deleteOne({ userId, token: fcmToken });
      } else {
        // Optional: remove all tokens for the user
        await UserToken.deleteMany({ userId });
      }
    }

    // Clear all cookies
    res.clearCookie("token", { httpOnly: true, sameSite: "Strict" });
    res.clearCookie("employee_id", { httpOnly: true, sameSite: "Strict" });
    res.clearCookie("companyCode", { httpOnly: true, sameSite: "Strict" });
    res.clearCookie("platform", { httpOnly: true, sameSite: "Strict" });

    res.status(200).json({
      message: "Logout successful",
      success: true,
    });

    next();
  } catch (error) {
    console.error("Logout error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports.authCheck = async (req, res) => {
  try {
    // const token = req.cookies.token;
    // console.log("Token: ", token);

    // if (!token) {
    //   return res.status(401).json({ message: "Unauthorized", success: false });
    // }
    const token = req.cookies.token || req.cookies.authToken;
    if (!token) return res.status(401).json({ message: "Unauthorized" });
    // const decoded = createPrivateToken(token);
    const decoded = jwt.verify(token, process.env.PRIVATE_KEY);

    if (!decoded) {
      return res.status(401).json({ message: "Invalid token", success: false });
    }
    // console.log("Decoded: ", decoded);

    const mapping = await EmailToCompanyCodeMapping.findOne({
      companyCode: decoded.companyCode.toString(),
    });

    if (!mapping) {
      return res.status(404).json({ message: "Company not found" });
    }

    const company = await Company.findOne({
      company_code: decoded.companyCode,
    });

    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }
    // console.log("Company: ", company);

    // const employee = company.employees.find(
    //   (emp) => emp._id.toString() === decoded.id
    // );

    // Now query Employee collection instead of company.employees
    const employee = await Employee.findOne({
      _id: decoded.id,
      company_id: company._id,
    }).lean();
    console.log("employee", employee);

    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }
    // console.log("Employee: ", employee);

    res.status(200).json({
      success: true,
      message: "User authenticated",
      employee: {
        email: employee.employee_details.email,
        employee_id: employee.employee_id,
        company_code: decoded.companyCode,
        job_roles: employee.job_roles,
      },
    });
  } catch (error) {
    console.error("Auth check error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// Function to generate a password reset token
const generateResetToken = (email, companyCode) => {
  const secret = process.env.JWT_SECRET + email + companyCode;
  const payload = {
    email,
    companyCode,
    expires: Date.now() + 3600000, // Token expires in 1 hour
  };
  return jwt.sign(payload, secret);
};

module.exports.forgotPassword = async (req, res) => {
  console.log("Forgot Password clicked ");

  try {
    const { email } = req.body;
    // console.log("email", email);

    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const mapping = await EmailToCompanyCodeMapping.findOne({
      email: email.toLowerCase(),
    }).lean();
    console.log("mapping", mapping);

    if (!mapping) {
      return res.status(404).json({ message: "Email not found" });
    }

    // companyCode can be in old or new format
    const code = mapping.companyCode || mapping.company_code;

    if (!code) {
      return res
        .status(400)
        .json({ message: "Company code missing in mapping" });
    }

    const company = await Company.findOne({
      $or: [{ companyCode: code }, { company_code: code }],
    });

    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    // const employee = company.employees.find(
    //   (emp) => emp.employee_details.email.toLowerCase() === email.toLowerCase()
    // );
    // Step 2: Find the employee
    const employee = await Employee.findOne({
      company_id: company._id,
      "employee_details.email": email.toLowerCase(),
    });

    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }

    const resetToken = generateResetToken(email, (mapping.companyCode || mapping.company_code));
    console.log("Reset Token: ", resetToken);
    console.log("Email: ", email);

    await sendPasswordResetLink(email, resetToken);

    res.status(200).json({
      message: "Password reset link sent to your email",
      success: true,
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports.resetPassword = async (req, res) => {
  console.log("Reset Password clicked ");

  try {
    const { token, password } = req.body;
    console.log("Token: ", token);

    if (!token || !password) {
      return res
        .status(400)
        .json({ message: "Token and password are required" });
    }
    console.log("1");

    let decoded;
    try {
      console.log("before decode ");

      // decoded = jwt.verify(token, process.env.JWT_SECRET);

      const tempDecoded = jwt.decode(token); // Decode without verifying to get email & companyCode
      if (!tempDecoded) {
        return res.status(400).json({ message: "Invalid token format" });
      }
      const secret =
        process.env.JWT_SECRET + tempDecoded.email + tempDecoded.companyCode;
      decoded = jwt.verify(token, secret);
      console.log("After decode ");
    } catch (err) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }

    const { email, companyCode, expires } = decoded;
    // console.log("Email: ", email);
    // console.log("Company Code: ", typeof companyCode);
    // console.log("Expires: ", expires);

    if (Date.now() > expires) {
      return res.status(400).json({ message: "Token has expired" });
    }

    const mapping = await EmailToCompanyCodeMapping.findOne({
      email: email.toLowerCase(),
    }).lean();

    if (!mapping || (mapping.companyCode || mapping.company_code) !== companyCode) {
      return res.status(400).json({ message: "Invalid token data" });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    const employee = await Employee.findOne({
      company_id: company._id,
      "employee_details.email": email.toLowerCase(),
    });
    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }

    employee.password = await bcrypt.hash(password, 10);

    await employee.save();

    res.status(200).json({
      message: "Password reset successful",
      success: true,
    });
  } catch (error) {
    console.error("Reset password error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports.changeFirstPassword = async (req, res) => {
  try {
    const { password, confirmPassword } = req.body;
    const token = req.cookies.token;

    if (!token) {
      return res.status(401).json({ message: "Authentication required" });
    }

    if (!password || !confirmPassword) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ message: "Passwords do not match" });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.PRIVATE_KEY);
    } catch (err) {
      return res.status(401).json({ message: "Invalid or expired token" });
    }

    const { employee_id, companyCode, email } = decoded;

    const mapping = await EmailToCompanyCodeMapping.findOne({
      email: email.toLowerCase(),
    }).lean();

    if (!mapping || (mapping.companyCode || mapping.company_code) !== companyCode) {
      return res.status(401).json({ message: "Invalid company code" });
    }

    const company = await Company.findOne({ company_code: companyCode });

    if (!company) {
      return res.status(404).json({ message: "Company not found" });
    }

    const employee = await Employee.findOne({
      company_id: company._id,
      "employee_details.email": email.toLowerCase(),
      employee_id: employee_id,
    });

    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    employee.password = hashedPassword;
    employee.firstTimeLogin = false;
    company.markModified("employees");
    await employee.save();

    res.status(200).json({ message: "Password changed successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Internal server error" });
  }
};
