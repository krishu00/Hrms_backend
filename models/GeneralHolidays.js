const mongoose = require("mongoose");
const { ObjectId } = mongoose.Schema.Types;

const HolidayGroupSchema = new mongoose.Schema(
  {
    // company_code: {
    //   type: Number,
    //   required: true,
    // },
    groupName: {
      type: String,
      required: true,
      trim: true,
      unique: true, // Optional: Ensure group names are unique within a company
    },
    description: {
      type: String,
      trim: true,
    },
    leaves: [
      { // Define the structure of a single leave object within the array
        isOptionalHoliday: {
          type: Boolean,
          default: false,
        },
        holiday_date: {
          type: Date,
          required: true,
        },
        holiday_name: {
          type: String,
          required: true,
        },
        day: {
          type: String,
        },
      },
    ],
    leaveYear: {
      type: {
        startDate: {
          type: Date,
          required: true,
        },
        endDate: {
          type: Date,
          required: true,
        },
      },
      required: true,
    },
    leaveType: {
      type: String,
      required: true,
      default: "general", // You can set a default leave type for the group
    },
  },
  { timestamps: true }
);

const HolidayGroup = mongoose.model("HolidayGroup", HolidayGroupSchema);
module.exports =  HolidayGroup  ;







// We no longer need the separate Holiday model if leaves are embedded
// const HolidaySchema = new mongoose.Schema(
//   {
//     holidayGroup: {
//       type: ObjectId,
//       ref: "HolidayGroup", // Reference to the HolidayGroup model
//       required: true,
//     },
//     company_code: {
//       type: Number,
//       required: true,
//     },
//     isOptionalHoliday: {
//       type: Boolean,
//       default: false,
//     },
//     holiday_date: {
//       type: Date,
//       required: true,
//     },
//     holiday_name: {
//       type: String,
//       required: true,
//     },
//     day: {
//       type: String,
//     },
//   },
//   { timestamps: true }
// );
//
// const Holiday = mongoose.model("Holiday", HolidaySchema);

 // Only export HolidayGroup






// const mongoose = require("mongoose");

// const GeneralHolidaysSchema = new mongoose.Schema(
//   {
//     company_code: {
//       type: Number,
//       required: true,
//     },
//     leaveYear: {
//       type: {
//         startDate: {
//           type: Date,
//           required: true,
//         },
//         endDate: {
//           type: Date,
//           required: true,
//         },
//       },
//       required: true,
//     },
//     isOptionalHoliday: {
//       type: Boolean,
//       default: false,
//     },
//     holiday_date: {
//       type: Date,
//       required: true,
//     },
//     holiday_name: {
//       type: String,
//       required: true,
//     },
//     day: {
//       // You might want to automatically store the day of the week
//       type: String,
//     },
//     leaveType:{
//         type: String,
//         required: true,
//     }
//   },
//   { timestamps: true }
// );

// const GeneralHolidays = mongoose.model(
//   "GeneralHolidays",
//   GeneralHolidaysSchema
// );
// module.exports = GeneralHolidays;
