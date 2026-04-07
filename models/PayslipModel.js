const mongoose = require("mongoose");

const PayslipSchema = new mongoose.Schema(
  {
    company_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },
    employeeId: {
      type: String,
      required: true,
      trim: true,
    },
    // The name of the employee at the time of payroll generation
    employeeName: {
      type: String,
      required: true,
    },
    // e.g., "2026"
    year: {
      type: Number,
      required: true,
    },
    // e.g., 2 (for February)
    month: {
      type: Number,
      required: true,
    },
    periodKey: {
      type: String, // e.g., "2026-01-20__2026-02-19" (Link to PayrollAttendance)
    },
    processingDate: {
      type: Date,
      default: Date.now,
    },

    // --- PAYROLL CALCULATIONS ---
    payrollSummary: {
      totalDays: { type: Number, default: 0 },
      payableDays: { type: Number, default: 0 },
    },

    // 🚨 NEW: Dynamic Components Array
    salaryDetails: [
      {
        name: { type: String, required: true },
        type: { type: String, required: true }, // "Earning", "Deduction", "Statutory Component"
        monthlyAmount: { type: Number, default: 0 }, // Base CTC amount
        calculatedAmount: { type: Number, default: 0 }, // Pro-rated amount actually paid
        isAdjustment: { type: Boolean, default: false }, // True if from adjustments table
      },
    ],
    seperation_of_pf: {
      epf_contri_remitted: {
        type: Number,
        default: 0,
      },
      eps_contri_remitted: {
        type: Number,
        default: 0,
      },
      epf_eps_diff_remitted: {
        type: Number,
        default: 0,
      },
    },
    // --- FINAL PAY SUMMARY ---
    grossEarnings: { type: Number, default: 0 },
    grossDeductions: { type: Number, default: 0 },
    netPay: { type: Number, required: true },
  },
  {
    timestamps: true,
  },
);

// Ensure one payslip per employee per month/year per company
// PayslipSchema.index(
//   { company_id: 1, employeeId: 1, payPeriod: 1, financialYear: 1 },
//   { unique: true },
// );
PayslipSchema.index(
  { company_id: 1, employeeId: 1, month: 1, year: 1 },
  { unique: true },
);
module.exports = mongoose.model("Payslip", PayslipSchema);
