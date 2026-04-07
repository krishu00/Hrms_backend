const mongoose = require("mongoose");

const Attendance_Schema = new mongoose.Schema({
  employee_Id: {
    type: String,
  },
  company_code: {
    type: Number,
  },
  punch_in_time: {
    type: Date,
  },
  punch_in_time_longitude_coordinates: {
    type: Number,
  },
  punch_in_time_latitude_coordinates: {
    type: Number,
  },

  punch_out_time: {
    type: Date,
  },
  punch_out_time_longitude_coordinates: {
    type: Number,
  },
  punch_out_time_latitude_coordinates: {
    type: Number,
  },

  punch_in_device: {
    type: String,
  },
  punch_out_device: {
    type: String,
  },
  date: {
    type: Date,
  },
  working_hours: {
    type: Number,
  },
  opened: {
    type: Boolean,
  },
  status: {
    type: String,
  },
});

const Attendance = mongoose.model("Attendance", Attendance_Schema);

module.exports = Attendance;
