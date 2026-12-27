import mongoose from 'mongoose';
const { Schema, model } = mongoose;

export const User = model('User', new Schema({
  email: { type: String, unique: true }, name: String, hash: String,
  role: { type: String, enum: ['fan', 'admin'], default: 'fan' }
}));

const ball = new Schema({
  matchId: String, seq: Number, innings: Number, over: Number,
  batter: String, bowler: String, runs: Number, wide: Boolean, wicket: Boolean,
  score: { runs: Number, wickets: Number, legal: Number },
  next: { innings: Number, over: Number }, // first over that has not started
  commentary: String
}, { versionKey: false });
ball.index({ matchId: 1, seq: 1 }, { unique: true });
export const Ball = model('Ball', ball);

const prediction = new Schema({
  matchId: String, userId: String, name: String, innings: Number, over: Number,
  bucket: String, points: { type: Number, default: 0 }
});
prediction.index({ matchId: 1, userId: 1, innings: 1, over: 1 }, { unique: true });
export const Prediction = model('Prediction', prediction);

export const Chat = model('Chat', new Schema(
  { matchId: String, userId: String, name: String, text: String },
  { timestamps: true }
));
