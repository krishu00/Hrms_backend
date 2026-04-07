const cron = require("node-cron");
const { sendReminders } = require("../controllers/RequestHandleController");

// ⏰ Cron to run at 11:00 AM every 2nd day
cron.schedule("0 11 */2 * *", async () => {
  console.log("📅 Running reminder job at 11:00 AM every 2nd day...");
  try {
    await sendReminders();
    console.log("✅ Reminder job completed.");
  } catch (error) {
    console.error("❌ Error running reminder job:", error);
  }
});
