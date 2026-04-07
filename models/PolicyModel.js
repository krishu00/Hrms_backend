const mongoose = require("mongoose");

const Policy_Schema = new mongoose.Schema({
  company_code: {
    type: Number,
    required: true,
  },
  working_hours: {
    type: Number,
    required: true,
  },
  start_punch_in_time: {
    type: Date,
    required: true,
  },
  end_punch_in_time: {
    type: Date,
    required: true,
  },
  on_time_hours: {
    type: Number,
    required: true,
  },
  holiday_template: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "HolidayGroup",
  },
  Holiday_groupName: {
    type: String,
  },
  payroll_cycle: {
    start_day: {
      type: Number,
      required: true, // 1–31
      min: 1,
      max: 31,
    },
    end_day: {
      type: Number,
      required: true, // 1–31
      min: 1,
      max: 31,
    },
  },
});

const Policy = mongoose.model("Policy", Policy_Schema);

module.exports = Policy;
