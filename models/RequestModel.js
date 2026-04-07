const { request } = require("express");
const mongoose = require("mongoose");

const CompOffDateSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    workingHours: { type: String },

    dayValue: { type: Number, enum: [1, 0.5], required: true },
    reason: { type: String },

    claimed_amount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const ClaimedLeaveDateSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true },
    days_claimed: { type: Number, enum: [1, 0.5], required: true },
  },
  { _id: false }
);
const Request_Schema = new mongoose.Schema({
  requestor_id: {
    type: String,
    required: true,
  },
  requestor_name: {
    type: String,
    required: true,
  },
  requestor_email: {
    type: String,
    required: true,
  },
  request_type: {
    type: String,
  },
  leave_type: {
    type: String,
  },
  number_of_days: {
    type: Number,
  },
  start_date: {
    type: Date,
  },
  end_date: {
    type: Date,
  },
  reminderCount: { type: Number, default: 0 },
  reason: {
    type: String,
  },
  new_asset_type: {
    type: String,
  },
  repair_asset: {
    brand_name: {
      type: String,
    },
    model_number: {
      type: String,
    },
    asset_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Asset",
    },
  },
  subject: {
    type: String,
  },
  reminder_days: {
    type: Number,
  },

  list_of_approvers: [
    {
      employee_id: {
        type: String,
        required: true,
      },
      name: {
        type: String,
        required: true,
      },
      email_id: {
        type: String,
        required: true,
      },
    },
  ],

  accepted_array: [
    {
      approver_name: {
        type: String,
      },
      approver_id: {
        type: String,
      },
      action_date: {
        type: Date,
      },
      remarks: {
        type: String,
      },
    },
  ],
  rejected_array: [
    {
      approver_name: {
        type: String,
      },
      approver_id: {
        type: String,
      },
      action_date: {
        type: Date,
      },
      remarks: {
        type: String,
      },
    },
  ],

  completed_or_not: {
    type: Boolean,
  },
  isApproved: {
    type: Boolean,
  },
  completed_date: {
    type: Date,
  },
  Current_approver_remarks: {
    type: String,
  },
  current_approver_id: {
    type: String,
  },
  current_level: {
    type: Number,
  },

  raised_on: {
    type: Date,
    default: Date.now,
  },
  regulariseData: [
    {
      date: {
        type: Date,
      },
      punch_in_time: {
        type: String,
      },
      punch_out_time: {
        type: String,
      },
      working_hours: {
        type: String,
      },
      reason: {
        type: String,
      },
    },
  ],
  compOffData: [CompOffDateSchema],
  claimed_leave_dates: [ClaimedLeaveDateSchema],
  encrypt_id: { type: String, required: true },
  isTokenConsumed: {
  type: Boolean,
  default: false,
},
});

const EmployeeDetails = mongoose.model("Request", Request_Schema);

module.exports = EmployeeDetails;
