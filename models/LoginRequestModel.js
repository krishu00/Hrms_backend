const mongoose = require("mongoose");

const LoginRequestSchema = new mongoose.Schema({
  companyName: {
    type: String,
    required: true,
  },
  employeeDetails: {
    name: {
      type: String,
      required: true,
    },
    contact: {
      type: Number,
      required: true,
    },
    personal_email: {
      type: String,
      required: true,
    },
    date_of_birth: {
      type: Date,
    },
    designation: {
      type: String,
      required: true,
    },
  },
});

const LoginRequest = mongoose.model("LoginRequest", LoginRequestSchema);

console.log( "login request ",LoginRequest);
console.log("login " , LoginRequestSchema.companyName);


module.exports = LoginRequest;
