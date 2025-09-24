const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema({
  // 基本信息
  teamId: {
    type: String,
    unique: true,
    required: true,
    index: true
  },
  title: {
    type: String,
    required: true,
    maxlength: 100,
    trim: true
  },
  description: {
    type: String,
    maxlength: 500,
    trim: true
  },
  
  // 队长信息
  captain: {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User'
    },
    nickname: String,
    avatar: String
  },
  
  // 游戏模式信息
  gameMode: {
    type: String,
    required: true,
    enum: ['park', 'rec', 'proam', 'mycareer', 'playground', 'tournament'],
    index: true
  },
  
  // 组队类型和需求
  teamType: {
    type: String,
    required: true,
    enum: ['1缺2', '1缺3', '1缺4', '2缺1', '2缺2', '2缺3', '3缺1', '3缺2', '4缺1'],
    index: true
  },
  
  // 当前队员
  currentMembers: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    nickname: String,
    avatar: String,
    position: {
      type: String,
      enum: ['PG', 'SG', 'SF', 'PF', 'C']
    },
    joinedAt: {
      type: Date,
      default: Date.now
    }
  }],
  
  // 需要的位置
  neededPositions: [{
    type: String,
    enum: ['PG', 'SG', 'SF', 'PF', 'C', 'ANY']
  }],
  
  // 队伍要求
  requirements: {
    playStyle: {
      type: String,
      enum: ['casual', 'competitive', 'balanced'],
      required: true,
      index: true
    },
    skillLevel: {
      min: {
        type: Number,
        min: 1,
        max: 100,
        default: 1
      },
      max: {
        type: Number,
        min: 1,
        max: 100,
        default: 100
      }
    },
    reputation: {
      min: {
        type: Number,
        min: 0,
        max: 100,
        default: 0
      }
    },
    location: {
      city: String,
      province: String,
      preferLocal: {
        type: Boolean,
        default: false
      }
    },
    voiceChat: {
      type: Boolean,
      default: false
    },
    ageRange: {
      min: {
        type: Number,
        min: 13,
        max: 60
      },
      max: {
        type: Number,
        min: 13,
        max: 60
      }
    }
  },
  
  // 状态信息
  status: {
    type: String,
    enum: ['recruiting', 'full', 'playing', 'completed', 'cancelled'],
    default: 'recruiting',
    index: true
  },
  
  // 匹配相关
  matchingEnabled: {
    type: Boolean,
    default: true,
    index: true
  },
  priority: {
    type: Number,
    default: 0,
    index: true
  },
  
  // 申请列表
  applications: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    nickname: String,
    avatar: String,
    position: String,
    message: String,
    appliedAt: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected'],
      default: 'pending'
    }
  }],
  
  // 邀请列表
  invitations: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    message: String,
    invitedAt: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'expired'],
      default: 'pending'
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000) // 24小时后过期
    }
  }],
  
  // 时间信息
  scheduledTime: {
    type: Date,
    index: true
  },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7天后过期
    index: true
  },
  
  // 统计信息
  stats: {
    views: {
      type: Number,
      default: 0
    },
    applications: {
      type: Number,
      default: 0
    },
    matches: {
      type: Number,
      default: 0
    }
  },
  
  // 标签
  tags: [String],
  
  // 元数据
  metadata: {
    createdFrom: {
      type: String,
      enum: ['manual', 'quick_match', 'auto_match'],
      default: 'manual'
    },
    lastMatchAttempt: Date,
    matchAttempts: {
      type: Number,
      default: 0
    }
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// 索引
teamSchema.index({ gameMode: 1, teamType: 1, status: 1 });
teamSchema.index({ 'requirements.playStyle': 1, status: 1 });
teamSchema.index({ createdAt: -1 });
teamSchema.index({ expiresAt: 1 });
teamSchema.index({ 'captain.userId': 1 });
teamSchema.index({ matchingEnabled: 1, status: 1, priority: -1 });

// 虚拟字段
teamSchema.virtual('currentSize').get(function() {
  return this.currentMembers.length;
});

teamSchema.virtual('maxSize').get(function() {
  const sizeMap = {
    '1缺2': 3, '1缺3': 4, '1缺4': 5,
    '2缺1': 3, '2缺2': 4, '2缺3': 5,
    '3缺1': 4, '3缺2': 5,
    '4缺1': 5
  };
  return sizeMap[this.teamType] || 5;
});

teamSchema.virtual('neededSize').get(function() {
  return this.maxSize - this.currentSize;
});

teamSchema.virtual('isFull').get(function() {
  return this.currentSize >= this.maxSize;
});

teamSchema.virtual('isExpired').get(function() {
  return this.expiresAt < new Date();
});

// 中间件
teamSchema.pre('save', function(next) {
  // 自动更新状态
  if (this.isFull && this.status === 'recruiting') {
    this.status = 'full';
  } else if (!this.isFull && this.status === 'full') {
    this.status = 'recruiting';
  }
  
  // 过期检查
  if (this.isExpired && this.status === 'recruiting') {
    this.status = 'cancelled';
  }
  
  next();
});

// 实例方法
teamSchema.methods.addMember = function(userInfo) {
  if (this.isFull) {
    throw new Error('队伍已满');
  }
  
  // 检查用户是否已在队伍中
  const existingMember = this.currentMembers.find(
    member => member.userId.toString() === userInfo.userId.toString()
  );
  
  if (existingMember) {
    throw new Error('用户已在队伍中');
  }
  
  this.currentMembers.push({
    userId: userInfo.userId,
    nickname: userInfo.nickname,
    avatar: userInfo.avatar,
    position: userInfo.position
  });
  
  // 更新状态
  if (this.isFull) {
    this.status = 'full';
  }
  
  return this.save();
};

teamSchema.methods.removeMember = function(userId) {
  const memberIndex = this.currentMembers.findIndex(
    member => member.userId.toString() === userId.toString()
  );
  
  if (memberIndex === -1) {
    throw new Error('用户不在队伍中');
  }
  
  // 不能移除队长
  if (this.captain.userId.toString() === userId.toString()) {
    throw new Error('不能移除队长');
  }
  
  this.currentMembers.splice(memberIndex, 1);
  
  // 更新状态
  if (this.status === 'full') {
    this.status = 'recruiting';
  }
  
  return this.save();
};

teamSchema.methods.updateApplication = function(userId, status) {
  const application = this.applications.find(
    app => app.userId.toString() === userId.toString()
  );
  
  if (!application) {
    throw new Error('申请不存在');
  }
  
  application.status = status;
  return this.save();
};

teamSchema.methods.addApplication = function(userInfo, message = '') {
  // 检查是否已申请
  const existingApp = this.applications.find(
    app => app.userId.toString() === userInfo.userId.toString() && app.status === 'pending'
  );
  
  if (existingApp) {
    throw new Error('已提交申请，请等待处理');
  }
  
  // 检查是否已在队伍中
  const isMember = this.currentMembers.some(
    member => member.userId.toString() === userInfo.userId.toString()
  );
  
  if (isMember) {
    throw new Error('已在队伍中');
  }
  
  this.applications.push({
    userId: userInfo.userId,
    nickname: userInfo.nickname,
    avatar: userInfo.avatar,
    position: userInfo.position,
    message
  });
  
  this.stats.applications += 1;
  return this.save();
};

teamSchema.methods.calculateMatchScore = function(userProfile) {
  let score = 0;
  
  // 位置匹配 (30分)
  if (this.neededPositions.includes('ANY') || 
      this.neededPositions.some(pos => userProfile.gameProfile.preferredPositions.includes(pos))) {
    score += 30;
  }
  
  // 游戏风格匹配 (25分)
  if (this.requirements.playStyle === userProfile.gameProfile.playStyle) {
    score += 25;
  } else if (this.requirements.playStyle === 'balanced') {
    score += 15;
  }
  
  // 技能等级匹配 (20分)
  const userSkill = userProfile.gameProfile.skillLevel;
  if (userSkill >= this.requirements.skillLevel.min && 
      userSkill <= this.requirements.skillLevel.max) {
    score += 20;
  } else {
    const diff = Math.min(
      Math.abs(userSkill - this.requirements.skillLevel.min),
      Math.abs(userSkill - this.requirements.skillLevel.max)
    );
    score += Math.max(0, 20 - diff);
  }
  
  // 声望匹配 (15分)
  if (userProfile.gameProfile.reputation >= this.requirements.reputation.min) {
    score += 15;
  }
  
  // 地理位置匹配 (10分)
  if (this.requirements.location.preferLocal && 
      userProfile.city === this.requirements.location.city) {
    score += 10;
  } else if (!this.requirements.location.preferLocal) {
    score += 5;
  }
  
  return Math.min(100, score);
};

// 静态方法
teamSchema.statics.findAvailableTeams = function(filters = {}) {
  const query = {
    status: 'recruiting',
    matchingEnabled: true,
    expiresAt: { $gt: new Date() }
  };
  
  if (filters.gameMode) {
    query.gameMode = filters.gameMode;
  }
  
  if (filters.teamType) {
    query.teamType = filters.teamType;
  }
  
  if (filters.playStyle) {
    query['requirements.playStyle'] = filters.playStyle;
  }
  
  return this.find(query)
    .populate('captain.userId', 'nickname avatar gameProfile')
    .populate('currentMembers.userId', 'nickname avatar gameProfile')
    .sort({ priority: -1, createdAt: -1 });
};

teamSchema.statics.findExpiredTeams = function() {
  return this.find({
    status: { $in: ['recruiting', 'full'] },
    expiresAt: { $lt: new Date() }
  });
};

module.exports = mongoose.model('Team', teamSchema);