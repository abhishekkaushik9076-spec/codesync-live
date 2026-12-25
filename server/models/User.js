import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    password: { type: String, default: null },
    googleId: { type: String, default: null },
    avatar: { type: String, default: "" },
    lastLogin: { type: Date, default: Date.now },
    loginCount: { type: Number, default: 1 },
    loginHistory: [{ type: Date }],
    resetOtp: { type: String, default: null },
    resetOtpExpiry: { type: Date, default: null },
  },
  { timestamps: true },
);

export default mongoose.model("User", userSchema);
