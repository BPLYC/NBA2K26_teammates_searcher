const mongoose = require('mongoose');

const matchRequestSchema = new mongoose.Schema({
  // 基本信息
  requestId: {
    type: String,
    unique: true,
    required: true,
    index: true
  },
  
  // 用户信息
  user: {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
      index: true
    },
    nickname: String,
    avatar: String,
    gameProfile: {
      preferredPositions: [String],
      playStyle: String,
      skillLevel: Number,
      reputation: Number
    }
  },
  
  // 匹配偏好
  preferences: {
    gameMode: {
      type: String,
      required: true,
      enum: ['park', 'rec', 'proam', 'mycareer', 'playground', 'tournament'],
      index: true
    },
    teamTypes: [{
      type: String,
      enum: ['1缺2', '1缺3', '1缺4', '2缺1', '2缺2', '2缺3', '3缺1', '3缺2', '4缺1']
    }],
    preferredPositions: [{
      type: String,
      enum: ['PG', 'SG', 'SF', 'PF', 'C', 'ANY']
    }],
    playStyle: {
      type: String,
      enum: ['casual', 'competitive', 'balanced'],
      required: true
    },
    skillLevelRange: {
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
    location: {
      city: String,
      province: String,
      preferLocal: {
        type: Boolean,
        default: false
      },
      maxDistance: {
        type: Number,
        default: 0 // 0表示不限制距离
      }
    },
    requirements: {
      voiceChat: {
        type: Boolean,
        default: false
      },
      minReputation: {
        type: Number,
        min: 0,
        max: 100,
        default: 0
      },
      ageRange: {
        min: Number,
        max: Number
      }
    }
  },
  
  // 匹配状态
  status: {
    type: String,
    enum: ['active', 'matched', 'cancelled', 'expired'],
    default: 'active',
    index: true
  },
  
  // 匹配结果
  matchedTeams: [{
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team'
    },
    matchScore: Number,
    matchedAt: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'expired'],
      default: 'pending'
    }
  }],
  
  // 匹配历史
  matchHistory: [{
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team'
    },
    matchScore: Number,
    action: {
      type: String,
      enum: ['matched', 'applied', 'rejected', 'ignored']
    },
    timestamp: {
      type: Date,
      default: Date.now
    }
  }],
  
  // 优先级和权重
  priority: {
    type: Number,
    default: 0,
    index: true
  },
  weight: {
    type: Number,
    default: 1.0
  },
  
  // 匹配配置
  matchingConfig: {
    autoApply: {
      type: Boolean,
      default: false
    },
    minMatchScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 60
    },
    maxMatches: {
      type: Number,
      min: 1,
      max: 20,
      default: 10
    },
    notifyOnMatch: {
      type: Boolean,
      default: true
    }
  },
  
  // 时间信息
  activeUntil: {
    type: Date,
    default: () => new Date(Date.now() + 24 * 60 * 60 * 1000), // 24小时
    index: true
  },
  lastMatchAttempt: {
    type: Date,
    index: true
  },
  
  // 统计信息
  stats: {
    matchAttempts: {
      type: Number,
      default: 0
    },
    teamsMatched: {
      type: Number,
      default: 0
    },
    applicationsSubmitted: {
      type: Number,
      default: 0
    },
    acceptedApplications: {
      type: Number,
      default: 0
    }
  },
  
  // 元数据
  metadata: {
    deviceInfo: {
      platform: String,
      version: String
    },
    location: {
      latitude: Number,
      longitude: Number,
      accuracy: Number
    },
    createdFrom: {
      type: String,
      enum: ['manual', 'quick_match', 'auto_match'],
      default: 'manual'
    }
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// 索引
matchRequestSchema.index({ 'user.userId': 1, status: 1 });
matchRequestSchema.index({ status: 1, 'preferences.gameMode': 1 });
matchRequestSchema.index({ status: 1, priority: -1, createdAt: -1 });
matchRequestSchema.index({ activeUntil: 1 });
matchRequestSchema.index({ lastMatchAttempt: 1 });

// 虚拟字段
matchRequestSchema.virtual('isActive').get(function() {
  return this.status === 'active' && this.activeUntil > new Date();
});

matchRequestSchema.virtual('isExpired').get(function() {
  return this.activeUntil < new Date();
});

matchRequestSchema.virtual('successRate').get(function() {
  if (this.stats.applicationsSubmitted === 0) return 0;
  return (this.stats.acceptedApplications / this.stats.applicationsSubmitted * 100).toFixed(1);
});

// 中间件
matchRequestSchema.pre('save', function(next) {
  // 自动更新过期状态
  if (this.isExpired && this.status === 'active') {
    this.status = 'expired';
  }
  
  next();
});

// 实例方法
matchRequestSchema.methods.addMatchedTeam = function(teamId, matchScore) {
  // 检查是否已匹配过该队伍
  const existingMatch = this.matchedTeams.find(
    match => match.teamId.toString() === teamId.toString()
  );
  
  if (existingMatch) {
    return false;
  }
  
  // 检查是否超过最大匹配数量
  if (this.matchedTeams.length >= this.matchingConfig.maxMatches) {
    // 移除最低分的匹配
    this.matchedTeams.sort((a, b) => a.matchScore - b.matchScore);
    this.matchedTeams.shift();
  }
  
  this.matchedTeams.push({
    teamId,
    matchScore,
    matchedAt: new Date()
  });
  
  // 按匹配分数排序
  this.matchedTeams.sort((a, b) => b.matchScore - a.matchScore);
  
  this.stats.teamsMatched += 1;
  this.lastMatchAttempt = new Date();
  
  return true;
};

matchRequestSchema.methods.updateMatchStatus = function(teamId, status) {
  const match = this.matchedTeams.find(
    match => match.teamId.toString() === teamId.toString()
  );
  
  if (!match) {
    throw new Error('匹配记录不存在');
  }
  
  match.status = status;
  
  // 添加到历史记录
  this.matchHistory.push({
    teamId,
    matchScore: match.matchScore,
    action: status,
    timestamp: new Date()
  });
  
  if (status === 'accepted') {
    this.status = 'matched';
    this.stats.acceptedApplications += 1;
  }
  
  return this.save();
};

matchRequestSchema.methods.calculateTeamMatchScore = function(team) {
  let score = 0;
  
  // 游戏模式匹配 (必须匹配)
  if (team.gameMode !== this.preferences.gameMode) {
    return 0;
  }
  
  // 队伍类型匹配 (20分)
  if (this.preferences.teamTypes.includes(team.teamType)) {
    score += 20;
  }
  
  // 位置匹配 (25分)
  const userPositions = this.user.gameProfile.preferredPositions;
  const neededPositions = team.neededPositions;
  
  if (neededPositions.includes('ANY') || 
      neededPositions.some(pos => userPositions.includes(pos))) {
    score += 25;
  }
  
  // 游戏风格匹配 (20分)
  if (team.requirements.playStyle === this.preferences.playStyle) {
    score += 20;
  } else if (team.requirements.playStyle === 'balanced' || 
             this.preferences.playStyle === 'balanced') {
    score += 10;
  }
  
  // 技能等级匹配 (15分)
  const userSkill = this.user.gameProfile.skillLevel;
  if (userSkill >= team.requirements.skillLevel.min && 
      userSkill <= team.requirements.skillLevel.max) {
    score += 15;
  } else {
    const diff = Math.min(
      Math.abs(userSkill - team.requirements.skillLevel.min),
      Math.abs(userSkill - team.requirements.skillLevel.max)
    );
    score += Math.max(0, 15 - diff * 0.5);
  }
  
  // 声望匹配 (10分)
  if (this.user.gameProfile.reputation >= team.requirements.reputation.min) {
    score += 10;
  }
  
  // 地理位置匹配 (10分)
  if (this.preferences.location.preferLocal && 
      team.requirements.location.city === this.preferences.location.city) {
    score += 10;
  } else if (!this.preferences.location.preferLocal) {
    score += 5;
  }
  
  return Math.min(100, score);
};

matchRequestSchema.methods.shouldAutoApply = function(matchScore) {
  return this.matchingConfig.autoApply && 
         matchScore >= this.matchingConfig.minMatchScore;
};

matchRequestSchema.methods.extendActiveTime = function(hours = 24) {
  this.activeUntil = new Date(Date.now() + hours * 60 * 60 * 1000);
  return this.save();
};

// 静态方法
matchRequestSchema.statics.findActiveRequests = function(filters = {}) {
  const query = {
    status: 'active',
    activeUntil: { $gt: new Date() }
  };
  
  if (filters.gameMode) {
    query['preferences.gameMode'] = filters.gameMode;
  }
  
  if (filters.userId) {
    query['user.userId'] = filters.userId;
  }
  
  return this.find(query)
    .populate('user.userId', 'nickname avatar gameProfile')
    .sort({ priority: -1, createdAt: -1 });
};

matchRequestSchema.statics.findExpiredRequests = function() {
  return this.find({
    status: 'active',
    activeUntil: { $lt: new Date() }
  });
};

matchRequestSchema.statics.findRequestsForMatching = function(limit = 100) {
  return this.find({
    status: 'active',
    activeUntil: { $gt: new Date() },
    $or: [
      { lastMatchAttempt: { $exists: false } },
      { lastMatchAttempt: { $lt: new Date(Date.now() - 5 * 60 * 1000) } } // 5分钟前
    ]
  })
  .sort({ priority: -1, createdAt: 1 })
  .limit(limit);
};

module.exports = mongoose.model('MatchRequest', matchRequestSchema);