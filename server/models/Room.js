import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    language: {
      type: String,
      default: "javascript",
    },
    code: {
      type: String,
      default: "// Start coding together...\n",
    },
  },
  { timestamps: true },
);

export default mongoose.model("Room", roomSchema);
