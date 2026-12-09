// The group chat's one settings record. "locked" means only staff may post.
import mongoose from 'mongoose';

const chatSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'main' },
  locked: { type: Boolean, default: false },
});

export const ChatSetting = mongoose.model('ChatSetting', chatSettingSchema);
