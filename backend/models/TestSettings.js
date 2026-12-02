const mongoose = require('mongoose');

const testSettingsSchema = new mongoose.Schema({
  campus: {
    type: String,
    trim: true,
    default: ''
  },
  department: {
    type: String,
    trim: true,
    default: ''
  },
  duration: {
    type: Number,
    required: true,
    min: 5,
    max: 360,
    default: 60
  },
  passingPercentage: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
    default: 50
  },
  cutoffPercentage: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
    default: 60
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

testSettingsSchema.index({ campus: 1, department: 1 }, { unique: true });

module.exports = mongoose.model('TestSettings', testSettingsSchema);
