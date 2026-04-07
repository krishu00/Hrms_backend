const admin = require("./firebase"); 
const UserToken = require("../models/UserTokenModel");

const sendFCMNotification = async ({ tokens, title, body, data }) => {
  if (!tokens || tokens.length === 0) return;

  try {
    const message = {
      notification: { title, body },
      data: data || {},
      tokens,
    };

    // Use sendEachForMulticast (new API in v13+)
    const response = await admin.messaging().sendEachForMulticast(message);

    console.log(
      "FCM sent:",
      response.successCount,
      "successful,",
      response.failureCount,
      "failed"
    );

    // Remove invalid tokens
    response.responses.forEach((resp, idx) => {
      if (!resp.success) {
        const badToken = tokens[idx];
        UserToken.deleteOne({ token: badToken }).catch(console.error);
      }
    });

    return response;
  } catch (err) {
    console.error("FCM send error:", err);
    throw err;
  }
};

module.exports = {sendFCMNotification};
