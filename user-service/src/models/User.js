const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  // 微信相关信息
  openid: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  unionid: {
    type: String,
    sparse: true,
    index: true
  },
  
  // 基本信息
  nickname: {
    type: String,
    required: true,
    trim: true,
    maxlength: 50
  },
  avatar: {
    type: String,
    default: ''
  },
  region: {
    type: String,
    default: '',
    maxlength: 100
  },
  phone: {
    type: String,
    sparse: true,
    match: /^1[3-9]\d{9}$/
  },
  
  // 游戏资料
  gameProfile: {
    // 常玩位置
    preferredPositions: [{
      type: String,
      enum: ['PG', 'SG', 'SF', 'PF', 'C'],
      required: true
    }],
    
    // 游戏风格
    playStyle: {
      type: String,
      enum: ['casual', 'competitive', 'mixed'],
      default: 'casual'
    },
    
    // 声望等级
    reputationLevel: {
      type: Number,
      min: 1,
      max: 99,
      default: 1
    },
    
    // 在线时间段
    onlineHours: [{
      type: String,
      match: /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]-([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/
    }],
    
    // 游戏经验
    gameExperience: {
      type: String,
      enum: ['beginner', 'intermediate', 'expert'],
      default: 'beginner'
    },
    
    // 常玩模式
    preferredModes: [{
      type: String,
      enum: ['park_3v3', 'rec_5v5', 'proam_5v5', 'myteam'],
      default: ['park_3v3']
    }],
    
    // 个人简介
    bio: {
      type: String,
      maxlength: 200,
      default: ''
    }
  },
  
  // 用户设置
  settings: {
    // 允许通知
    allowNotification: {
      type: Boolean,
      default: true
    },
    
    // 自动匹配
    autoMatch: {
      type: Boolean,
      default: true
    },
    
    // 显示在线状态
    showOnlineStatus: {
      type: Boolean,
      default: true
    },
    
    // 隐私设置
    privacy: {
      showPhone: {
        type: Boolean,
        default: false
      },
      showRegion: {
        type: Boolean,
        default: true
      }
    }
  },
  
  // 用户统计
  stats: {
    // 总匹配次数
    totalMatches: {
      type: Number,
      default: 0
    },
    
    // 成功匹配次数
    successfulMatches: {
      type: Number,
      default: 0
    },
    
    // 用户评分
    rating: {
      type: Number,
      min: 1,
      max: 5,
      default: 5
    },
    
    // 评价次数
    ratingCount: {
      type: Number,
      default: 0
    },
    
    // 最后活跃时间
    lastActiveAt: {
      type: Date,
      default: Date.now
    }
  },
  
  // 状态
  status: {
    type: String,
    enum: ['active', 'inactive', 'banned'],
    default: 'active'
  },
  
  // 时间戳
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  },
  lastLoginAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  versionKey: false
});

// 索引
userSchema.index({ 'gameProfile.preferredPositions': 1 });
userSchema.index({ 'gameProfile.playStyle': 1 });
userSchema.index({ 'gameProfile.reputationLevel': 1 });
userSchema.index({ region: 1 });
userSchema.index({ status: 1 });
userSchema.index({ createdAt: -1 });
userSchema.index({ 'stats.lastActiveAt': -1 });

// 复合索引
userSchema.index({ 
  'gameProfile.preferredPositions': 1, 
  'gameProfile.playStyle': 1,
  'gameProfile.reputationLevel': 1,
  region: 1,
  status: 1
});

// 虚拟字段：匹配成功率
userSchema.virtual('stats.successRate').get(function() {
  if (this.stats.totalMatches === 0) return 0;
  return Math.round((this.stats.successfulMatches / this.stats.totalMatches) * 100);
});

// 虚拟字段：是否在线（需要结合Redis数据）
userSchema.virtual('isOnline').get(function() {
  // 这个字段需要在查询时动态设置
  return this._isOnline || false;
});

// 中间件：更新时间戳
userSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

userSchema.pre('findOneAndUpdate', function(next) {
  this.set({ updatedAt: new Date() });
  next();
});

// 实例方法：更新最后活跃时间
userSchema.methods.updateLastActive = function() {
  this.stats.lastActiveAt = new Date();
  return this.save();
};

// 实例方法：增加匹配统计
userSchema.methods.addMatchStats = function(isSuccessful = false) {
  this.stats.totalMatches += 1;
  if (isSuccessful) {
    this.stats.successfulMatches += 1;
  }
  return this.save();
};

// 实例方法：更新用户评分
userSchema.methods.updateRating = function(newRating) {
  const currentTotal = this.stats.rating * this.stats.ratingCount;
  this.stats.ratingCount += 1;
  this.stats.rating = (currentTotal + newRating) / this.stats.ratingCount;
  return this.save();
};

// 实例方法：获取公开信息
userSchema.methods.getPublicProfile = function() {
  const user = this.toObject();
  
  // 移除敏感信息
  delete user.openid;
  delete user.unionid;
  
  // 根据隐私设置过滤信息
  if (!user.settings.privacy.showPhone) {
    delete user.phone;
  }
  if (!user.settings.privacy.showRegion) {
    delete user.region;
  }
  
  return user;
};

// 静态方法：根据游戏偏好查找用户
userSchema.statics.findByGamePreferences = function(preferences) {
  const query = { status: 'active' };
  
  if (preferences.positions && preferences.positions.length > 0) {
    query['gameProfile.preferredPositions'] = { $in: preferences.positions };
  }
  
  if (preferences.playStyle) {
    query['gameProfile.playStyle'] = preferences.playStyle;
  }
  
  if (preferences.minReputationLevel) {
    query['gameProfile.reputationLevel'] = { $gte: preferences.minReputationLevel };
  }
  
  if (preferences.region) {
    query.region = preferences.region;
  }
  
  return this.find(query);
};

// 静态方法：获取活跃用户统计
userSchema.statics.getActiveUserStats = function() {
  return this.aggregate([
    { $match: { status: 'active' } },
    {
      $group: {
        _id: null,
        totalUsers: { $sum: 1 },
        avgRating: { $avg: '$stats.rating' },
        avgReputationLevel: { $avg: '$gameProfile.reputationLevel' },
        totalMatches: { $sum: '$stats.totalMatches' },
        totalSuccessfulMatches: { $sum: '$stats.successfulMatches' }
      }
    }
  ]);
};

// 导出模型
const User = mongoose.model('User', userSchema);

module.exports = User;