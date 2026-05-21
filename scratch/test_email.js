require("../loadEnv").loadEnvironment();
const nodemailer = require("nodemailer");

const user = (process.env.EMAIL_USER || "").trim();
const pass = (process.env.EMAIL_PASS || "").trim().replace(/\s+/g, "");

const transporter = nodemailer.createTransport({
  host: "smtp.gmail.com",
  port: 587,
  secure: false, // true for 465, false for other ports
  auth: { user, pass },
});

const mailOptions = {
  from: `"FixMyStreet Test" <${user}>`,
  to: user,
  subject: "Nodemailer SMTP Test",
  text: "Hello! This is a test email to verify SMTP functionality.",
};

console.log("Sending test email to", user, "...");
transporter.sendMail(mailOptions, (error, info) => {
  if (error) {
    console.error("Error sending mail:", error);
  } else {
    console.log("Email sent successfully!");
    console.log("Response:", info.response);
    console.log("Message ID:", info.messageId);
  }
});
