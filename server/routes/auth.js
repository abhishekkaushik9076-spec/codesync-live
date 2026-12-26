import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import nodemailer from "nodemailer";
import { OAuth2Client } from "google-auth-library";
import User from "../models/User.js";

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const generateToken = (user) =>
  jwt.sign(
    { id: user._id.toString(), name: user.name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );

router.post("/signup", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: "All fields are required" });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ error: "Password must be at least 6 characters" });
    }
    if (await User.findOne({ email: email.toLowerCase().trim() })) {
      return res.status(400).json({ error: "Email already registered" });
    }

    const now = new Date();
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      lastLogin: now,
      loginCount: 1,
      loginHistory: [now],
    });
    res.status(201).json({
      token: generateToken(user),
      user: { id: user._id, name: user.name, email: user.email },
    });
  } catch {
    res.status(500).json({ error: "Signup failed" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email?.toLowerCase().trim() });
    if (
      !user ||
      !user.password ||
      !(await bcrypt.compare(password, user.password))
    ) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const now = new Date();
    user.lastLogin = now;
    user.loginCount = (user.loginCount || 0) + 1;
    user.loginHistory = [...(user.loginHistory || []), now];
    await user.save();

    res.json({
      token: generateToken(user),
      user: { id: user._id, name: user.name, email: user.email },
    });
  } catch {
    res.status(500).json({ error: "Login failed" });
  }
});

router.post("/google", async (req, res) => {
  try {
    const { credential, accessToken } = req.body;
    let googleId, email, name, picture;

    if (accessToken) {
      const userInfoRes = await fetch(
        "https://www.googleapis.com/oauth2/v3/userinfo",
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!userInfoRes.ok) throw new Error("Invalid Google access token");
      const profile = await userInfoRes.json();
      googleId = profile.sub;
      email = profile.email;
      name = profile.name;
      picture = profile.picture;
    } else {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      googleId = payload.sub;
      email = payload.email;
      name = payload.name;
      picture = payload.picture;
    }

    const now = new Date();
    let user = await User.findOne({ email: email.toLowerCase().trim() });

    if (!user) {
      user = await User.create({
        name,
        email: email.toLowerCase().trim(),
        googleId,
        avatar: picture,
        lastLogin: now,
        loginCount: 1,
        loginHistory: [now],
      });
    } else {
      if (!user.googleId) user.googleId = googleId;
      user.avatar = picture;
      user.lastLogin = now;
      user.loginCount = (user.loginCount || 0) + 1;
      user.loginHistory = [...(user.loginHistory || []), now];
      await user.save();
    }

    res.json({
      token: generateToken(user),
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        avatar: user.avatar,
      },
    });
  } catch (err) {
    console.error("Google Auth Error:", err);
    res.status(401).json({ error: "Google login failed" });
  }
});

router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email: email?.toLowerCase().trim() });
    if (!user) {
      return res
        .status(404)
        .json({ error: "No account found with this email" });
    }

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      return res
        .status(500)
        .json({ error: "Server EMAIL_USER / EMAIL_PASS missing in .env" });
    }

    const otp = crypto.randomInt(100000, 999999).toString();
    user.resetOtp = otp;
    user.resetOtpExpiry = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER.trim(),
        pass: process.env.EMAIL_PASS.replace(/\s+/g, ""),
      },
    });

    await transporter.sendMail({
      from: `"CodeSync Live" <${process.env.EMAIL_USER.trim()}>`,
      to: user.email,
      subject: `${otp} is your CodeSync Live Password Reset OTP`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 460px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #4f46e5; margin-top: 0;">CodeSync Live</h2>
          <p style="color: #334155; font-size: 14px;">Hi <b>${user.name}</b>,</p>
          <p style="color: #334155; font-size: 14px;">Use the following 6-digit OTP to reset your password. This code is valid for <b>10 minutes</b>:</p>
          <div style="margin: 20px 0; padding: 14px; background: #f1f5f9; border-radius: 8px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #0f172a;">
            ${otp}
          </div>
          <p style="color: #64748b; font-size: 12px;">If you did not request this, please ignore this email.</p>
        </div>
      `,
    });

    res.json({ message: "OTP sent to your email! Check Inbox or Spam." });
  } catch (err) {
    console.error("Email SMTP Error:", err);
    res.status(500).json({ error: "Email failed: " + err.message });
  }
});

router.post("/reset-password", async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    const user = await User.findOne({
      email: email?.toLowerCase().trim(),
      resetOtp: otp?.trim(),
      resetOtpExpiry: { $gt: new Date() },
    });

    if (!user) {
      return res.status(400).json({ error: "Invalid or expired OTP" });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.resetOtp = null;
    user.resetOtpExpiry = null;
    await user.save();

    res.json({ message: "Password reset successful! Please login." });
  } catch {
    res.status(500).json({ error: "Password reset failed" });
  }
});

export default router;
