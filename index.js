const express = require("express");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const authRoute = require("./routes/AuthRoute");
const { fetchAndUpdateAttendance } = require("./smartOffice/Smart_Office");
const notificationRoute = require("./routes/NotificationRoute");
require("dotenv").config();

const app = express();
const { MONGO_URL, PORT } = process.env;

// Database connection
mongoose
  .connect(MONGO_URL, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  })
  .then(() => console.log("✅ MongoDB connected successfully"))
  .catch((err) => console.error("❌ MongoDB connection error:", err));

// Middlewares
app.use(cookieParser());
app.use(express.json());

// Fetch attendance data on startup
fetchAndUpdateAttendance();

// CORS Setup
const allowedOrigins = [
  // "http://localhost:3001",
  // "https://hrms.mhsindia.com",
  "https://manas.teamerge.in",
  "http://localhost:3000",
  
];

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);

// Disable caching for all API responses
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.set("Pragma", "no-cache");
  res.set("Expires", "0");
  next();
});

// Routes
app.use("/", authRoute);
app.use("/api/notifications", notificationRoute);

// Crons
require("./crons/reminderCron");
require("./crons/attendanceCron");
require("./crons/leaveCreaditCron");

// Server start
app.listen(PORT || 8000, () => {
  console.log(`🚀 Server running on port ${PORT || 8000}`);
});
