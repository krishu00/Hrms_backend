const mongoose = require("mongoose");

const PayAdjustmentSchema = new mongoose.Schema({
  company_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Company",
    required: true,
  },
  employee_id: {
    type: String, // String ID (e.g., "EMP001") for display/search
    required: true,
    index: true 
  },
  employee_ref: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: "Employee", // Direct reference for population if needed
    required: false 
  },
  employee_name: {
    type: String,
    required: true,
  },
  
  // ✅ Payroll Period (Matches PayrollAttendance structure)
  // This allows the same user to have different adjustments in different months.
  period: {
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    // Key for unique identification (e.g., "2026-01-20__2026-02-19")
    periodKey: { type: String, required: true, index: true }, 
  },

  // ✅ Dynamic Adjustments Storage
  adjustments: [
    {
      component_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "SalaryComponent", // ✅ Added Reference to Component ID
        required: true
      },
      component_name: { 
        type: String, 
        required: true, 
        trim: true // e.g., "Performance Bonus"
      },
      amount: { 
        type: Number, 
        required: true 
      },
      type: {
        type: String,
        enum: ["Earning", "Deduction"], 
        required: true
      },
      remarks: {
        type: String,
        default: ""
      }
    }
  ],

  // Metadata
  created_by: {
    type: String, 
    default: "System"
  },
  is_processed: {
    type: Boolean,
    default: false // Becomes true once Salary Generation is done
  }

}, { timestamps: true });

// ✅ Compound Index:
// Ensures a user can only have ONE adjustment document per SPECIFIC pay period.
// They CAN have new documents for different periodKeys.
PayAdjustmentSchema.index({ company_id: 1, employee_id: 1, "period.periodKey": 1 }, { unique: true });

const PayAdjustment = mongoose.model("PayAdjustment", PayAdjustmentSchema);
module.exports = PayAdjustment;