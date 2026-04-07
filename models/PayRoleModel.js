const mongoose = require("mongoose");

const PayrollAttendanceSchema = new mongoose.Schema(
  {
    company_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },
    employee_ref: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    employee_id: {
      type: String,
      required: true,
      index: true,
    },

    employee_name: {
      type: String,
      required: true,
    },

    // ✅ payroll period (depends on company cycle)
    period: {
      startDate: { type: Date, required: true },
      endDate: { type: Date, required: true },

      // ✅ example: "2026-01-20__2026-02-19"
      periodKey: { type: String, required: true, index: true },
    },

    // ✅ counts
    totalDays: { type: Number, default: 0 },
    totalPresents: { type: Number, default: 0 },
    weekOffs: { type: Number, default: 0 },
    missPunch: { type: Number, default: 0 },
    lop: { type: Number, default: 0 },
    payableDays: { type: Number, default: 0 },
    totalLOP: { type: Number, default: 0 },

    // ✅ freeze logic
    isFreeze: { type: Boolean, default: false },
    freezedAt: { type: Date, default: null },
    freezedBy: { type: String, default: null },

    adjustmentsApplied: [
      {
        leaveTypeId: String,
        days: Number,
      },
    ],

    createdAt: { type: Date, default: Date.now },
    // updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

/**
 * ✅ Ensure only 1 entry per employee per cycle
 */
PayrollAttendanceSchema.index(
  { company_id: 1, employee_id: 1, "period.periodKey": 1 },
  { unique: true },
);

module.exports = mongoose.model("PayrollAttendance", PayrollAttendanceSchema);
