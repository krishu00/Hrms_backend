const router = require("express").Router();
const admin = require("../util/firebase");
const UserToken = require("../models/UserTokenModel");
const { authMiddleware } = require("../middlewares/AuthMiddleware");
console.log("Admin messaging exists:", !!admin.messaging);
console.log("sendMulticast exists:", typeof admin.messaging().sendMulticast);


// Send notification only to the logged-in user
router.post("/send-user", authMiddleware, async (req, res) => {
  try {
    const { title, body, data } = req.body;
    const userId = req.employee.employee_id; // coming from middleware
    console.log("userId", userId);
    console.log("data", data);

    if (!userId) {
      return res.status(400).json({ success: false, message: "Unauthorized: userId not found" });
    }

    const tokens = await UserToken.find({ userId }).select("token -_id");
    const tokenList = tokens.map(t => t.token);

    if (!tokenList.length) {
      return res.status(404).json({ success: false, message: "No tokens found for this user" });
    }

    // Send notifications individually
    const responses = await Promise.allSettled(
      tokenList.map(token =>
        admin.messaging().send({
          token,
          notification: { title, body },
          data: data || {},
        })
      )
    );

    // Remove invalid tokens
    responses.forEach((resp, idx) => {
      if (resp.status === "rejected") {
        const badToken = tokenList[idx];
        UserToken.deleteOne({ token: badToken }).catch(console.error);
      }
    });

    res.json({ success: true, responses });
  } catch (err) {
    console.error("Send user notification error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});



module.exports = router;
