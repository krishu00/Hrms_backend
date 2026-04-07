const mongoose = require('mongoose');

const AcceptedRequestSchema = new mongoose.Schema({
    requestor_id: {
        type: String,
        ref: "Employee",
        required: true,
    },
    requestor_name:{
        type: String,
        required: true,
    },
    requestor_email:{
        type: String,
        required: true,
    },
    approver_id:{
        type: String,
        ref: "Employee",
        required: true,
    },
    leaveType: {
        type: String,
        ref: "Leaves",
        required: true,
    },
    leave_applied_date:{
        type: Date,
      
    },
    leaveStartDate: {
        type: Date,
        required: true,
    },
    leaveEndDate: {
        type: Date,
        required: true,
    },
    leave_applied_reason:{
        type: String,
        required: true,
    },
    leaveStatus: {
        type: String,
        enum: ["approved", "rejected"],
        default: "approved",
    },
    approver_name:{
        type: String,
        required: true,
    },
    approver_email:{
        type: String,
        required: true,
    
    },
    remarks:{
        type: String,
        required: true,
    },
    action_date:{
        type: Date,
        default: Date.now,
    },
    number_of_days:{
        type: Number,
        required: true,
    },
    reason:{
        type: String,
        required: true,
    }
    
    });

const AcceptedRequest = mongoose.model('AcceptedRequest', AcceptedRequestSchema);
module.exports = AcceptedRequest;