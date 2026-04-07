// models/CTCStructure.js
const mongoose = require("mongoose");

const CTCStructureSchema = new mongoose.Schema({
  employee_id: { type: String, ref: "Employee", required: true },
  ctc: { type: Number, required: true },
  salaryTemplate: { type: mongoose.Schema.Types.ObjectId, ref: "SalaryTemplate", required: true },
  // valid_from: { type: Date, required: true },
  // valid_to: { type: Date },
  is_active: { type: Boolean, default: true },
  componentBreakup: [
    {
      component: { type: String }, // e.g., "Basic"
      abbreviation: { type: String },
      amount: { type: Number },
      formula: { type: String },
      pay_type:{type:String},
    }
  ]
  
}, { timestamps: true });

module.exports = mongoose.model("CTC_Structure", CTCStructureSchema);
