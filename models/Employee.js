const mongoose = require("mongoose");

const EmployeeSchema = new mongoose.Schema({
  // Link to the parent company
  company_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Company",
    required: true,
  },

  employee_id: {
    type: String,
    required: [true, "Employee ID is required"],
  },
  employee_type: {
    type: String,
    enum: ["In Company", "On Field", "in company", "on field"],
    required: [true, "Employee type is required"],
  },
  group_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Group",
    default: null,
  },
  employee_details: {
    name: {
      type: String,
      required: [true, "Your name is required"],
    },
    gender: {
      type: String,
      enum: ["Male", "Female", "Other", "male", "female", "other"],
      required: [true, "Your gender is required"],
    },
    contact: {
      type: Number,
      required: [true, "Your contact is required"],
    },
    email: {
      type: String,
      required: [true, "Your email is required"],
      unique: true,
    },
  },
  password: {
    type: String,
  },
  personal_details: {
    pan: {
      type: String,
      required: [true, " Pan is required"],
    },
    aadharcard: {
      type: Number,
      required: [true, "Aadhar card is required"],
    },
    personal_email: {
      type: String,
    },
    date_of_birth: {
      type: Date,
      required: [true, "Your date of birth is required"],
    },
  },
  current_address: {
    state: { type: String },
    city: { type: String },
    pin_code: { type: Number },
    landmark: { type: String },
    address_line_1: { type: String },
    address_line_2: { type: String },
  },
  permanent_address: {
    city: { type: String },
    state: { type: String },
    pin_code: { type: Number },
    landmark: { type: String },
    address_line_1: { type: String },
    address_line_2: { type: String },
  },
  other_details: {
    marital_status: {
      type: String,
      required: [true, "Your marital status is required"],
      enum: ["Single", "Married", "single", "married"],
    },
    passport: { type: String },
    father_name: { type: String },
    mother_name: { type: String },
    blood_group: { type: String },
  },
  official_details: {
    role: { type: String },
    designation: {
      required: [true, "Your Designation is required"],
      type: String,
    },
    department: { type: String },
    reporting_manager: {
      type: String,
      required: [true, "Reporting Manager is required"],
    },
    direct_reportees: [
      {
        reportees_id: { type: String },
        reportees_name: { type: String },
      },
    ],
    employee_status: {
      type: String,
      required: true,
      enum: ["Active", "Inactive", "Dummy", "active", "inactive", "dummy"],
    },
    payroll_type: { type: String },
    leave_template: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LeaveTemplate",
    },
  },
  verifyLocation: {
    type: Boolean,
  },
  insurance_details: {
    insurance_number: { type: String },
    insurance_company: { type: String },
    ins_start_date: { type: Date },
    ins_end_date: { type: Date },
  },
  account_details: {
    bank_details: {
      bank_name: { type: String, trim: true },
      account_number: {
        type: String,
        trim: true,
        required: [true, "Your account no. is required"],
      },
      ifsc_code: {
        type: String,
        trim: true,
        required: [true, "Your IFSC code is required"],
      },
      branch_name: { type: String, trim: true },
    },
    esi_number: { type: String, trim: true },
    pf_number: { type: String, trim: true, uppercase: true },
    entitled_to_eps: {
      type: Boolean,
      default: false,
    },
    restricted_basic_for_pf_calculation: {
      type: Boolean,
      default: false,
    },
  },
  firstTimeLogin: { type: Boolean, default: true },
  // weekly_off: [
  //   { day_off: { type: String, required: [true, "Week Off is required"] } },
  // ],
  weekly_off: [
    {
      day_off: { type: String },
      weekNumbers: [{ type: Number }],
      offType: {
        type: String,
        enum: ["Full Day", "Half Day"],
        default: "Full Day",
      },
    },
  ],
  weekly_off_rule_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "WeeklyHolidays",
    default: null,
  },
  weekly_off_rule_name: { type: String },
  job_roles: [
    {
      type: String,
      required: true,
      enum: [
        "admin",
        "manager",
        "user",
        "Admin",
        "Manager",
        "User",
        "super admin",
        "Super Admin",
      ],
    },
  ],
  joining_date: {
    type: Date,
    required: true,
  },
  created_at: {
    type: Date,
    default: Date.now,
  },
});

const Employee = mongoose.model("Employee", EmployeeSchema);
module.exports = Employee;
