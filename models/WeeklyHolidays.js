const mongoose = require("mongoose");

const WeeklyRuleSchema = new mongoose.Schema(
  {
    day: {
      type: String,
      enum: [
        "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"
      ],
      required: true,
    },
    // Which weeks is this day OFF? (e.g., [1, 2, 3, 4, 5] for all, or [2, 4] for alternate)
    weekNumbers: [
      {
        type: Number,
        enum: [1, 2, 3, 4, 5],
        required: true,
      },
    ],
    // Handling 5.5 days working (Half Day leaves)
    offType: {
        type: String,
        enum: ["Full Day", "Half Day"],
        default: "Full Day"
    }
  },
  { _id: false } // No need for unique IDs for sub-documents
);

const WeeklyHolidaysSchema = new mongoose.Schema({
  companyCode: {
    type: String,
    required: true,
  },
  ruleName: {
    type: String, // e.g., "Standard Banking Shift"
    required: true,
  },
  // The new powerful array that handles mixed rules
  effectiveRules: [WeeklyRuleSchema], 
  
  // Optional: Keep valid range if these rules only apply for a specific year
  validFrom: { type: Date },
  validTo: { type: Date },
  
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

// Compound index to prevent duplicate rule names for the same company
WeeklyHolidaysSchema.index({ companyCode: 1, ruleName: 1 }, { unique: true });

const WeeklyHolidays = mongoose.model("WeeklyHolidays", WeeklyHolidaysSchema);
module.exports = WeeklyHolidays;