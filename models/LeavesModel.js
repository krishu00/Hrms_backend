const mongoose = require("mongoose");
const LeavesSchema = new mongoose.Schema({
  leave_name: {
    type: String,
    required: true,
  },
  abbreviation: {
    type: String,
    required: true,
  },
  display_name: {
    type: String,
    required: true,
  },
  allowed_gender: {
    type: String,
    enum: ["Male", "Female", "All"],
    default: "All", 
  }, 
  status: {
    type: String,
    enum: ["ACTIVE", "INACTIVE"],
    default: "ACTIVE",
  },
  leave_credit_frequency: {
    type: String,
    enum: ["Monthly", "Yearly", "Manual"],
    required: true,
  },
  leave_credit_on: {
    type: String,
    enum: ["First Day", "Last Day", "N/A"],
    required: true,
  },
  leave_credit_is_attendance_department: {
    type: Boolean,
    default: false,
  },
  attendance_dependent_percentage: {
    type: Number,
    default: 0,
  },
  proration_applicable_for_new_joinees: {
    type: Boolean,
    default: false,
  },
  leave_credit_no_of_days: {
    type: Number,
    required: true,
  },
  leave_carry_forward: {
    type: Boolean,
    default: false,
  },
  max_leave_carry_forward_days_in_year: {
    type: Number,
    // required: true,
  },
  is_encashable: {
    type: Boolean,
    default: false,
  },
  max_leave_days_encashable: {
    type: Number,
    // required: true,
  },
  new_joinee_cut_off_rules: { type: Boolean, default: false },
  showTable: [
    {
      from_day: {
        type: Number,
      },
      to_day: {
        type: Number,
      },
      no_of_leaves: {
        type: Number,
      },
    },
  ],
});

const Leaves = mongoose.model("Leaves", LeavesSchema);
module.exports = Leaves;
