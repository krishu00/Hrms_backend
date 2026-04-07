// models/LeavesBalanceSchema.js (Updated based on previous discussion)
const mongoose = require("mongoose");

const LeaveTypeDetailSchema = new mongoose.Schema(
  {
    leaveTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Leaves", // Reference to the Leaves model
      required: true,
    },
    leaveTypeName: {
      type: String,
      required: true,
    },
    openingBalance: {
      // OB
      type: Number,
      default: 0,
      min: 0,
    },
    availedBalance: {
      // AV
      type: Number,
      default: 0,
      min: 0,
    },
    earnedBalance: {
      // EARNED
      type: Number,
      default: 0,
      min: 0,
    },
    encashedBalance: {
      // ENCASHED
      type: Number,
      default: 0,
      min: 0,
    },
    closingBalance: {
      // CB (calculated as OB + EARNED - AV - Encash)
      type: Number,
      default: 0,
    },
    compOffSourceRequests: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Request", // Reference the Request model
      },
    ],
  },
  { _id: false }
);

const EmployeeLeaveBalanceSchema = new mongoose.Schema({
  employeeId: {
    // type: mongoose.Schema.Types.ObjectId,
    type: String,
    ref: "Employee",
    required: true,
    // unique: true, // Unique per employee for their *current* year's balance
  },
  financialYear: {
    // Crucial for yearly tracking
    type: Number,
    // type: String,
    required: true,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  leaveDetails: [LeaveTypeDetailSchema], // Array of leave balances by type for this year

  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  balance_including_pending_leaves_SL: {
    type: Number,
    default: 0,
  },
  balance_including_pending_leaves_Al: {
    type: Number,
    default: 0,
  },
  balance_including_pending_leaves_ML: {
    type: Number,
    default: 0,
  },
  balance_including_pending_leaves_CO: { type: Number, default: 0 },
  balance_excluding_pending_leaves_CO: {
    type: Number,
    default: 0,
  },
  balance_excluding_pending_leaves_SL: {
    type: Number,
    default: 0,
  },
  balance_excluding_pending_leaves_AL: {
    type: Number,
    default: 0,
  },
  balance_excluding_pending_leaves_ML: {
    type: Number,
    default: 0,
  },
});

// EmployeeLeaveBalanceSchema.index(
//   { employeeId: 1, financialYear: 1 },
//   { unique: true }
// );

const EmployeeLeaveBalance = mongoose.model(
  "EmployeeLeaveBalance",
  EmployeeLeaveBalanceSchema
);
module.exports = EmployeeLeaveBalance;
