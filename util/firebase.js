
// firebase.js
const admin = require("firebase-admin");
console.log("prpoject id", process.env.FIREBASE_PROJECT_ID);
console.log("clientEmail", process.env.FIREBASE_CLIENT_EMAIL);
console.log(
  "private key ",
  process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
);

admin.initializeApp({
  credential: admin.credential.cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
  }),
});

module.exports = admin;
