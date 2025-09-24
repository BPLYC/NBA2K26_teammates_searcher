// pages/profile/profile.js
const app = getApp();
const { request } = require('../../utils/request');
const { formatTime } = require('../../utils/util');

Page({
  data: {
    // 用户信息
    userInfo: {},
    
    // 统计数据
    stats: {
      gamesPlayed: 0,
      winRate: 0,
      rating: 0,
      friends: 0
    },
    
    // 游戏信息
    gameInfo: {
      position: '',
      skillLevel: '',
      playTime: '',
      favoriteTeam: ''
    },
    
    // 成就徽章
    achievements: [],
    totalAchievements: 20,
    
    // 最近活动
    recentActivities: [],
    
    // 好友请求数量
    friendRequests: 0,
    
    // 版本信息
    version: '1.0.0',
    
    // 编辑资料弹窗
    showEditModal: false,
    editForm: {
      nickname: '',
      bio: ''
    },
    
    // 加载状态
    loading: false
  },

  onLoad() {
    console.log('Profile page loaded');
    this.initProfile();
  },

  onShow() {
    // 页面显示时刷新数据
    this.refreshProfile();
  },

  onPullDownRefresh() {
    this.refreshProfile().finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  // 初始化个人资料
  async initProfile() {
    this.setData({ loading: true });
    
    try {
      // 获取用户信息
      await this.loadUserInfo();
      
      // 加载统计数据
      await this.loadStats();
      
      // 加载游戏信息
      await this.loadGameInfo();
      
      // 加载成就数据
      await this.loadAchievements();
      
      // 加载最近活动
      await this.loadRecentActivities();
      
      // 加载好友请求数量
      await this.loadFriendRequests();
      
    } catch (error) {
      console.error('初始化个人资料失败:', error);
      wx.showToast({
        title: '加载失败',
        icon: 'error'
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  // 刷新个人资料
  async refreshProfile() {
    try {
      await Promise.all([
        this.loadUserInfo(),
        this.loadStats(),
        this.loadRecentActivities(),
        this.loadFriendRequests()
      ]);
    } catch (error) {
      console.error('刷新个人资料失败:', error);
    }
  },

  // 加载用户信息
  async loadUserInfo() {
    try {
      const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo');
      
      if (userInfo) {
        this.setData({ userInfo });
        return;
      }

      const response = await request({
        url: '/api/user/profile',
        method: 'GET'
      });

      if (response.success) {
        const userData = response.data;
        this.setData({ userInfo: userData });
        
        // 更新全局用户信息
        app.globalData.userInfo = userData;
        wx.setStorageSync('userInfo', userData);
      } else {
        throw new Error(response.message || '获取用户信息失败');
      }
    } catch (error) {
      console.error('加载用户信息失败:', error);
      
      // 使用模拟数据
      this.setData({
        userInfo: this.getMockUserInfo()
      });
    }
  },

  // 加载统计数据
  async loadStats() {
    try {
      const response = await request({
        url: '/api/user/stats',
        method: 'GET'
      });

      if (response.success) {
        this.setData({
          stats: response.data
        });
      } else {
        throw new Error(response.message || '获取统计数据失败');
      }
    } catch (error) {
      console.error('加载统计数据失败:', error);
      
      // 使用模拟数据
      this.setData({
        stats: this.getMockStats()
      });
    }
  },

  // 加载游戏信息
  async loadGameInfo() {
    try {
      const response = await request({
        url: '/api/user/game-info',
        method: 'GET'
      });

      if (response.success) {
        this.setData({
          gameInfo: response.data
        });
      } else {
        throw new Error(response.message || '获取游戏信息失败');
      }
    } catch (error) {
      console.error('加载游戏信息失败:', error);
      
      // 使用模拟数据
      this.setData({
        gameInfo: this.getMockGameInfo()
      });
    }
  },

  // 加载成就数据
  async loadAchievements() {
    try {
      const response = await request({
        url: '/api/user/achievements',
        method: 'GET'
      });

      if (response.success) {
        this.setData({
          achievements: response.data.achievements || [],
          totalAchievements: response.data.total || 20
        });
      } else {
        throw new Error(response.message || '获取成就数据失败');
      }
    } catch (error) {
      console.error('加载成就数据失败:', error);
      
      // 使用模拟数据
      this.setData({
        achievements: this.getMockAchievements()
      });
    }
  },

  // 加载最近活动
  async loadRecentActivities() {
    try {
      const response = await request({
        url: '/api/user/recent-activities',
        method: 'GET',
        data: {
          limit: 5
        }
      });

      if (response.success) {
        const activities = response.data.map(activity => ({
          ...activity,
          time: this.formatActivityTime(activity.timestamp || activity.createdAt)
        }));
        
        this.setData({
          recentActivities: activities
        });
      } else {
        throw new Error(response.message || '获取最近活动失败');
      }
    } catch (error) {
      console.error('加载最近活动失败:', error);
      
      // 使用模拟数据
      this.setData({
        recentActivities: this.getMockRecentActivities()
      });
    }
  },

  // 加载好友请求数量
  async loadFriendRequests() {
    try {
      const response = await request({
        url: '/api/friends/requests/count',
        method: 'GET'
      });

      if (response.success) {
        this.setData({
          friendRequests: response.data.count || 0
        });
      }
    } catch (error) {
      console.error('加载好友请求数量失败:', error);
      
      // 使用模拟数据
      this.setData({
        friendRequests: 2
      });
    }
  },

  // 格式化活动时间
  formatActivityTime(timestamp) {
    const now = Date.now();
    const activityTime = new Date(timestamp).getTime();
    const diff = now - activityTime;
    
    if (diff < 60000) { // 1分钟内
      return '刚刚';
    } else if (diff < 3600000) { // 1小时内
      return `${Math.floor(diff / 60000)}分钟前`;
    } else if (diff < 86400000) { // 24小时内
      return `${Math.floor(diff / 3600000)}小时前`;
    } else if (diff < 2592000000) { // 30天内
      return `${Math.floor(diff / 86400000)}天前`;
    } else {
      return formatTime(new Date(timestamp), 'MM-dd');
    }
  },

  // 更换头像
  onChangeAvatar() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        this.uploadAvatar(res.tempFilePaths[0]);
      }
    });
  },

  // 上传头像
  async uploadAvatar(filePath) {
    wx.showLoading({
      title: '上传中...'
    });

    try {
      // TODO: 实现头像上传
      console.log('上传头像:', filePath);
      
      // 模拟上传成功
      setTimeout(() => {
        this.setData({
          'userInfo.avatar': filePath
        });
        
        wx.hideLoading();
        wx.showToast({
          title: '头像更新成功',
          icon: 'success'
        });
      }, 1500);
      
    } catch (error) {
      console.error('上传头像失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '上传失败',
        icon: 'error'
      });
    }
  },

  // 编辑资料
  onEditProfile() {
    this.setData({
      showEditModal: true,
      editForm: {
        nickname: this.data.userInfo.nickname || '',
        bio: this.data.userInfo.bio || ''
      }
    });
  },

  // 关闭编辑弹窗
  onCloseEditModal() {
    this.setData({
      showEditModal: false
    });
  },

  // 阻止事件冒泡
  stopPropagation() {
    // 阻止点击弹窗内容时关闭弹窗
  },

  // 昵称输入
  onNicknameInput(e) {
    this.setData({
      'editForm.nickname': e.detail.value
    });
  },

  // 简介输入
  onBioInput(e) {
    this.setData({
      'editForm.bio': e.detail.value
    });
  },

  // 保存资料
  async onSaveProfile() {
    const { nickname, bio } = this.data.editForm;
    
    if (!nickname.trim()) {
      wx.showToast({
        title: '请输入昵称',
        icon: 'none'
      });
      return;
    }

    wx.showLoading({
      title: '保存中...'
    });

    try {
      const response = await request({
        url: '/api/user/profile',
        method: 'PUT',
        data: {
          nickname: nickname.trim(),
          bio: bio.trim()
        }
      });

      if (response.success) {
        // 更新本地数据
        this.setData({
          'userInfo.nickname': nickname.trim(),
          'userInfo.bio': bio.trim(),
          showEditModal: false
        });
        
        // 更新全局用户信息
        const updatedUserInfo = {
          ...this.data.userInfo,
          nickname: nickname.trim(),
          bio: bio.trim()
        };
        app.globalData.userInfo = updatedUserInfo;
        wx.setStorageSync('userInfo', updatedUserInfo);
        
        wx.hideLoading();
        wx.showToast({
          title: '保存成功',
          icon: 'success'
        });
      } else {
        throw new Error(response.message || '保存失败');
      }
    } catch (error) {
      console.error('保存资料失败:', error);
      wx.hideLoading();
      wx.showToast({
        title: '保存失败',
        icon: 'error'
      });
    }
  },

  // 分享资料
  onShareProfile() {
    wx.showShareMenu({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline']
    });
    
    wx.showToast({
      title: '长按分享',
      icon: 'none'
    });
  },

  // 编辑游戏信息
  onEditGameInfo() {
    wx.navigateTo({
      url: '/pages/game-info/game-info'
    });
  },

  // 查看成就详情
  onViewAchievement(e) {
    const achievement = e.currentTarget.dataset.achievement;
    
    if (!achievement.unlocked) {
      wx.showToast({
        title: '成就未解锁',
        icon: 'none'
      });
      return;
    }
    
    wx.showModal({
      title: achievement.name,
      content: achievement.description || '恭喜获得此成就！',
      showCancel: false
    });
  },

  // 查看全部成就
  onViewAllAchievements() {
    wx.navigateTo({
      url: '/pages/achievements/achievements'
    });
  },

  // 导航到好友页面
  onNavigateToFriends() {
    wx.navigateTo({
      url: '/pages/friends/friends'
    });
  },

  // 导航到游戏记录
  onNavigateToHistory() {
    wx.navigateTo({
      url: '/pages/history/history'
    });
  },

  // 导航到设置页面
  onNavigateToSettings() {
    wx.navigateTo({
      url: '/pages/settings/settings'
    });
  },

  // 导航到意见反馈
  onNavigateToFeedback() {
    wx.navigateTo({
      url: '/pages/feedback/feedback'
    });
  },

  // 导航到关于我们
  onNavigateToAbout() {
    wx.navigateTo({
      url: '/pages/about/about'
    });
  },

  // 退出登录
  onLogout() {
    wx.showModal({
      title: '确认退出',
      content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          this.performLogout();
        }
      }
    });
  },

  // 执行退出登录
  async performLogout() {
    wx.showLoading({
      title: '退出中...'
    });

    try {
      // 调用退出登录接口
      await request({
        url: '/api/auth/logout',
        method: 'POST'
      });
    } catch (error) {
      console.error('退出登录失败:', error);
    }

    // 清除本地数据
    wx.clearStorageSync();
    app.globalData.userInfo = null;
    app.globalData.token = null;

    wx.hideLoading();
    
    // 跳转到登录页面
    wx.reLaunch({
      url: '/pages/login/login'
    });
  },

  // 获取模拟用户信息
  getMockUserInfo() {
    return {
      id: 'user123',
      nickname: 'NBA2K高手',
      avatar: '/assets/images/default-avatar.png',
      bio: '热爱篮球，享受游戏！',
      level: 15,
      createdAt: Date.now() - 86400000 * 30 // 30天前注册
    };
  },

  // 获取模拟统计数据
  getMockStats() {
    return {
      gamesPlayed: 128,
      winRate: 73,
      rating: 2156,
      friends: 42
    };
  },

  // 获取模拟游戏信息
  getMockGameInfo() {
    return {
      position: '得分后卫',
      skillLevel: '专业级',
      playTime: '晚上8-11点',
      favoriteTeam: '洛杉矶湖人'
    };
  },

  // 获取模拟成就数据
  getMockAchievements() {
    return [
      {
        id: '1',
        name: '新手上路',
        icon: '/assets/icons/achievement-1.png',
        unlocked: true,
        description: '完成第一场比赛'
      },
      {
        id: '2',
        name: '连胜达人',
        icon: '/assets/icons/achievement-2.png',
        unlocked: true,
        description: '获得5连胜'
      },
      {
        id: '3',
        name: '社交达人',
        icon: '/assets/icons/achievement-3.png',
        unlocked: true,
        description: '添加10个好友'
      },
      {
        id: '4',
        name: '百场老将',
        icon: '/assets/icons/achievement-4.png',
        unlocked: true,
        description: '完成100场比赛'
      },
      {
        id: '5',
        name: '传奇球员',
        icon: '/assets/icons/achievement-5.png',
        unlocked: false,
        description: '达到传奇级别'
      },
      {
        id: '6',
        name: '完美表现',
        icon: '/assets/icons/achievement-6.png',
        unlocked: false,
        description: '单场得分50+'
      },
      {
        id: '7',
        name: '团队合作',
        icon: '/assets/icons/achievement-7.png',
        unlocked: false,
        description: '单场助攻15+'
      },
      {
        id: '8',
        name: '防守专家',
        icon: '/assets/icons/achievement-8.png',
        unlocked: false,
        description: '单场抢断10+'
      }
    ];
  },

  // 获取模拟最近活动
  getMockRecentActivities() {
    const now = Date.now();
    
    return [
      {
        id: '1',
        title: '完成了一场1v1比赛',
        description: '对战队友小王，激烈的比赛！',
        icon: '/assets/icons/game.png',
        time: this.formatActivityTime(now - 1800000), // 30分钟前
        result: 'win'
      },
      {
        id: '2',
        title: '加入了新房间',
        description: '房间：湖人vs勇士，等待更多玩家',
        icon: '/assets/icons/room.png',
        time: this.formatActivityTime(now - 7200000), // 2小时前
        result: null
      },
      {
        id: '3',
        title: '添加了新好友',
        description: '与篮球小子成为好友',
        icon: '/assets/icons/friend.png',
        time: this.formatActivityTime(now - 21600000), // 6小时前
        result: null
      },
      {
        id: '4',
        title: '参加了团队赛',
        description: '3v3团队赛，配合默契',
        icon: '/assets/icons/team.png',
        time: this.formatActivityTime(now - 86400000), // 1天前
        result: 'win'
      },
      {
        id: '5',
        title: '解锁新成就',
        description: '获得"百场老将"成就徽章',
        icon: '/assets/icons/achievement.png',
        time: this.formatActivityTime(now - 172800000), // 2天前
        result: null
      }
    ];
  }
});