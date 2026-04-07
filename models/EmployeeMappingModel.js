
const mongoose = require('mongoose');


const EmployeeMappingSchema = new mongoose.Schema({
    employeeId: {
        type: String,
        required: true,
        unique: true
    },
    userId: {
        type: String,
        required: true,
        unique: true
    }
}, {
    timestamps: true
});

const EmployeeMapping = mongoose.model('EmployeeMapping', EmployeeMappingSchema);

module.exports = EmployeeMapping;