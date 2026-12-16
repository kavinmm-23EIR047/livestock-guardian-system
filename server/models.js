// Control plane only. Farm data is never stored here - it lives in each customer's own Firebase project.
import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };

export const Tenant = model('Tenant', new Schema({
  name: { type: String, required: true },
  timezone: { type: String, default: 'Asia/Kolkata' },
  suspended: { type: Boolean, default: false },
  // none: must connect a cloud or start the demo. demo: temporary sample farm. cloud: customer's Firebase.
  mode: { type: String, enum: ['none', 'demo', 'cloud'], default: 'none' },
  firebase: {
    projectId: String,
    databaseURL: String,
    clientEmail: String,
    credential: String, // encrypted service account
    connectedAt: Date,
  },
}, opts).index(
  // One Firebase project can belong to one customer only.
  { 'firebase.projectId': 1 },
  { unique: true, partialFilterExpression: { 'firebase.projectId': { $type: 'string' } } },
));

export const User = model('User', new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', index: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  phone: String,
  passwordHash: { type: String, required: true },
  role: { type: String, required: true },
  active: { type: Boolean, default: true },
  mustChangePassword: { type: Boolean, default: false },
  resetHash: String,
  resetExpires: Date,
  lastLoginAt: Date,
}, opts));

export const Session = model('Session', new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  userAgent: String,
  ip: String,
  lastSeenAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, expires: 0 },
}, opts));

export const DeviceKey = model('DeviceKey', new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  gatewayId: { type: String, required: true },
  keyHash: { type: String, required: true, unique: true },
  hint: String,
}, opts));

export const AuditLog = model('AuditLog', new Schema({
  tenantId: { type: Schema.Types.ObjectId, index: true },
  userId: Schema.Types.ObjectId,
  userName: String,
  action: String,
  detail: String,
  at: { type: Date, default: Date.now, expires: 180 * 86400 },
}));

export async function connectMongo(uri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([Tenant, User, Session, DeviceKey, AuditLog].map((m) => m.init()));
}
