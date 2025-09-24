// index.js
const app = getApp()
const { request } = require('../../utils/request')
const { formatTime, timeAgo } = require('../../utils/util')

Page({
  data: {
    // 用户信息
    userInfo: {},
    hasNotification: false,
    notificationCount: 0,
    
    // 搜索相关
    searchQuery: '',
    showFilterModal: false,
    filterOptions: {
      mode: '',
      skill: '',
      online: ''
    },
    
    // 筛选选项
    gameModes: [
      { label: '全部', value: '' },
      { label: '排位赛', value: 'ranked' },
      { label: '休闲模式', value: 'casual' },
      { label: '训练模式', value: 'training' },
      { label: '街头篮球', value: 'street' },
      { label: '职业联赛', value: 'pro' }
    ],
    skillLevels: [
      { label: '全部', value: '' },
      { label: '新手', value: 'beginner' },
      { label: '进阶', value: 'intermediate' },
      { label: '高手', value: 'advanced' },
      { label: '专家', value: 'expert' },
      { label: '职业', value: 'professional' }
    ],
    onlineStatus: [
      { label: '全部', value: '' },
      { label: '在线', value: 'online' },
      { label: '离线', value: 'offline' },
      { label: '游戏中', value: 'playing' }
    ],
    
    // 统计数据
    stats: {
      onlineUsers: 0,
      activeRooms: 0,
      todayMatches: 0,
      totalUsers: 0
    },
    
    // 热门房间
    popularRooms: [],
    
    // 推荐队友
    recommendedPlayers: [],
    
    // 最近活动
    recentActivity: [],
    
    // 加载状态
    loading: false,
    loadingText: '加载中...',
    
    // 刷新状态
    refreshing: false
  },

  onLoad(options) {
    console.log('Index page loaded with options:', options)
    this.initPage()
  },

  onShow() {
    console.log('Index page shown')
    this.refreshData()
  },

  onReady() {
    console.log('Index page ready')
  },

  onHide() {
    console.log('Index page hidden')
  },

  onUnload() {
    console.log('Index page unloaded')
  },

  // 页面初始化
  async initPage() {
    try {
      this.setData({ loading: true, loadingText: '初始化中...' })
      
      // 检查登录状态
      await this.checkLoginStatus()
      
      // 获取用户信息
      await this.getUserInfo()
      
      // 加载页面数据
      await this.loadPageData()
      
      // 检查通知
      await this.checkNotifications()
      
    } catch (error) {
      console.error('页面初始化失败:', error)
      wx.showToast({
        title: '初始化失败',
        icon: 'error'
      })
    } finally {
      this.setData({ loading: false })
    }
  },

  // 检查登录状态
  async checkLoginStatus() {
    try {
      const token = wx.getStorageSync('token')
      if (!token) {
        // 如果没有token，执行自动登录
        await this.autoLogin()
      } else {
        // 验证token是否有效
        app.globalData.token = token
      }
    } catch (error) {
      console.error('检查登录状态失败:', error)
      await this.autoLogin()
    }
  },

  // 自动登录（开发环境）
  async autoLogin() {
    try {
      console.log('执行自动登录...')
      
      // 尝试微信登录
      const loginResult = await this.wxLogin()
      if (loginResult.success) {
        return
      }
      
      // 如果微信登录失败，使用模拟数据
      this.useMockLogin()
      
    } catch (error) {
      console.error('自动登录失败:', error)
      // 使用模拟登录作为备用方案
      this.useMockLogin()
    }
  },

  // 微信登录
  async wxLogin() {
    return new Promise((resolve) => {
      wx.login({
        success: (res) => {
          if (res.code) {
            // 发送code到后端换取token
            wx.request({
              url: app.globalData.apiBaseUrl + '/auth/wechat-login',
              method: 'POST',
              data: {
                code: res.code,
                userInfo: {
                  nickName: '测试用户',
                  avatarUrl: '/images/default-avatar.png',
                  gender: 1,
                  city: '北京',
                  province: '北京',
                  country: '中国'
                }
              },
              success: (response) => {
                console.log('登录响应:', response)
                if (response.data && response.data.success) {
                  const { accessToken, user } = response.data.data
                  
                  // 保存到本地存储
                  wx.setStorageSync('token', accessToken)
                  wx.setStorageSync('userInfo', user)
                  
                  // 更新全局数据
                  app.globalData.token = accessToken
                  app.globalData.userInfo = user
                  
                  // 更新页面数据
                  this.setData({ userInfo: user })
                  
                  console.log('微信登录成功', { token: accessToken, user })
                  resolve({ success: true })
                } else {
                  console.error('登录失败:', response.data)
                  resolve({ success: false })
                }
              },
              fail: (err) => {
                console.error('登录请求失败:', err)
                resolve({ success: false })
              }
            })
          } else {
            console.error('获取微信登录code失败')
            resolve({ success: false })
          }
        },
        fail: (err) => {
          console.error('微信登录失败:', err)
          resolve({ success: false })
        }
      })
    })
  },

  // 使用模拟登录数据（备用方案）
  useMockLogin() {
    console.log('使用模拟登录数据...')
    
    // 生成符合JWT格式的模拟token
    const header = btoa(JSON.stringify({alg: 'HS256', typ: 'JWT'}))
    const payload = btoa(JSON.stringify({
      userId: 'mock_user_' + Date.now(),
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + (2 * 60 * 60) // 2小时后过期
    }))
    const signature = 'mock_signature'
    const mockToken = `${header}.${payload}.${signature}`
    
    const mockUserInfo = {
      _id: 'mock_user_' + Date.now(),
      nickname: '测试用户',
      avatar: '/images/default-avatar.png',
      openid: 'mock_openid_' + Date.now(),
      status: 'active',
      level: 'intermediate',
      platform: 'PS5'
    }
    
    // 保存到本地存储
    wx.setStorageSync('token', mockToken)
    wx.setStorageSync('userInfo', mockUserInfo)
    
    // 更新全局数据
    app.globalData.token = mockToken
    app.globalData.userInfo = mockUserInfo
    
    // 更新页面数据
    this.setData({ userInfo: mockUserInfo })
    
    console.log('模拟登录完成', { token: mockToken, userInfo: mockUserInfo })
  },

  // 获取用户信息
  async getUserInfo() {
    try {
      const userInfo = app.globalData.userInfo || {}
      this.setData({ userInfo })
      
      // 如果没有用户信息，尝试从本地获取
      if (!userInfo.id) {
        const localUserInfo = wx.getStorageSync('userInfo')
        if (localUserInfo) {
          this.setData({ userInfo: localUserInfo })
          app.globalData.userInfo = localUserInfo
        }
      }
    } catch (error) {
      console.error('获取用户信息失败:', error)
    }
  },

  // 加载页面数据
  async loadPageData() {
    try {
      const promises = [
        this.loadStats(),
        this.loadPopularRooms(),
        this.loadRecommendedPlayers(),
        this.loadRecentActivity()
      ]
      
      await Promise.all(promises)
    } catch (error) {
      console.error('加载页面数据失败:', error)
    }
  },

  // 加载统计数据
  async loadStats() {
    try {
      const response = await request({
        url: '/api/stats/overview',
        method: 'GET'
      })
      
      if (response.success) {
        this.setData({ stats: response.data })
      }
    } catch (error) {
      console.error('加载统计数据失败:', error)
      // 设置默认数据
      this.setData({
        stats: {
          onlineUsers: 1234,
          activeRooms: 89,
          todayMatches: 567,
          totalUsers: 12345
        }
      })
    }
  },

  // 加载热门房间
  async loadPopularRooms() {
    try {
      const response = await request({
        url: '/api/rooms/popular',
        method: 'GET',
        data: {
          limit: 10
        }
      })
      
      if (response.success) {
        const rooms = response.data.map(room => ({
          ...room,
          statusText: this.getRoomStatusText(room.status),
          modeText: this.getGameModeText(room.mode)
        }))
        this.setData({ popularRooms: rooms })
      }
    } catch (error) {
      console.error('加载热门房间失败:', error)
      // 设置模拟数据
      this.setData({
        popularRooms: this.getMockRooms()
      })
    }
  },

  // 加载推荐队友
  async loadRecommendedPlayers() {
    try {
      const response = await request({
        url: '/api/players/recommended',
        method: 'GET',
        data: {
          limit: 6
        }
      })
      
      if (response.success) {
        this.setData({ recommendedPlayers: response.data })
      }
    } catch (error) {
      console.error('加载推荐队友失败:', error)
      // 设置模拟数据
      this.setData({
        recommendedPlayers: this.getMockPlayers()
      })
    }
  },

  // 加载最近活动
  async loadRecentActivity() {
    try {
      const response = await request({
        url: '/api/activity/recent',
        method: 'GET',
        data: {
          limit: 5
        }
      })
      
      if (response.success) {
        const activities = response.data.map(activity => ({
          ...activity,
          timeAgo: timeAgo(activity.createdAt)
        }))
        this.setData({ recentActivity: activities })
      }
    } catch (error) {
      console.error('加载最近活动失败:', error)
      // 设置模拟数据
      this.setData({
        recentActivity: this.getMockActivity()
      })
    }
  },

  // 检查通知
  async checkNotifications() {
    try {
      const response = await request({
        url: '/api/notifications/unread',
        method: 'GET'
      })
      
      if (response.success) {
        this.setData({
          hasNotification: response.data.count > 0,
          notificationCount: response.data.count
        })
      }
    } catch (error) {
      console.error('检查通知失败:', error)
    }
  },

  // 刷新数据
  async refreshData() {
    if (this.data.refreshing) return
    
    try {
      this.setData({ refreshing: true })
      await this.loadPageData()
      await this.checkNotifications()
    } catch (error) {
      console.error('刷新数据失败:', error)
    } finally {
      this.setData({ refreshing: false })
    }
  },

  // 搜索输入
  onSearchInput(e) {
    this.setData({
      searchQuery: e.detail.value
    })
  },

  // 搜索确认
  onSearchConfirm(e) {
    const query = e.detail.value.trim()
    if (!query) return
    
    wx.navigateTo({
      url: `/pages/search/search?query=${encodeURIComponent(query)}`
    })
  },

  // 筛选按钮点击
  onFilterTap() {
    this.setData({ showFilterModal: true })
  },

  // 关闭筛选弹窗
  onCloseFilterModal() {
    this.setData({ showFilterModal: false })
  },

  // 筛选选项点击
  onFilterOptionTap(e) {
    const { type, value } = e.currentTarget.dataset
    this.setData({
      [`filterOptions.${type}`]: value
    })
  },

  // 重置筛选
  onResetFilter() {
    this.setData({
      filterOptions: {
        mode: '',
        skill: '',
        online: ''
      }
    })
  },

  // 应用筛选
  onApplyFilter() {
    const { filterOptions } = this.data
    this.setData({ showFilterModal: false })
    
    // 跳转到搜索页面并应用筛选
    const params = new URLSearchParams()
    Object.keys(filterOptions).forEach(key => {
      if (filterOptions[key]) {
        params.append(key, filterOptions[key])
      }
    })
    
    wx.navigateTo({
      url: `/pages/search/search?${params.toString()}`
    })
  },

  // 快速匹配
  onQuickMatch(e) {
    const { type } = e.currentTarget.dataset
    
    wx.showLoading({ title: '匹配中...' })
    
    // 模拟匹配过程
    setTimeout(() => {
      wx.hideLoading()
      wx.navigateTo({
        url: `/pages/match/match?type=${type}`
      })
    }, 2000)
  },

  // 通知点击
  onNotificationTap() {
    wx.navigateTo({
      url: '/pages/notifications/notifications'
    })
  },

  // 个人资料点击
  onProfileTap() {
    wx.navigateTo({
      url: '/pages/profile/profile'
    })
  },

  // 房间点击
  onRoomTap(e) {
    const { room } = e.currentTarget.dataset
    wx.navigateTo({
      url: `/pages/room/room?id=${room.id}`
    })
  },

  // 查看全部房间
  onViewAllRooms() {
    wx.navigateTo({
      url: '/pages/rooms/rooms'
    })
  },

  // 队友点击
  onPlayerTap(e) {
    const { player } = e.currentTarget.dataset
    wx.navigateTo({
      url: `/pages/player/player?id=${player.id}`
    })
  },

  // 邀请队友
  onInvitePlayer(e) {
    e.stopPropagation()
    const { player } = e.currentTarget.dataset
    
    wx.showModal({
      title: '邀请队友',
      content: `确定要邀请 ${player.name} 加入游戏吗？`,
      success: (res) => {
        if (res.confirm) {
          this.sendInvitation(player)
        }
      }
    })
  },

  // 与队友聊天
  onChatWithPlayer(e) {
    e.stopPropagation()
    const { player } = e.currentTarget.dataset
    
    wx.navigateTo({
      url: `/pages/chat/chat?userId=${player.id}&userName=${player.name}`
    })
  },

  // 发送邀请
  async sendInvitation(player) {
    try {
      wx.showLoading({ title: '发送邀请中...' })
      
      const response = await request({
        url: '/api/invitations/send',
        method: 'POST',
        data: {
          targetUserId: player.id,
          type: 'game',
          message: '邀请你一起游戏'
        }
      })
      
      if (response.success) {
        wx.showToast({
          title: '邀请已发送',
          icon: 'success'
        })
      } else {
        throw new Error(response.message)
      }
    } catch (error) {
      console.error('发送邀请失败:', error)
      wx.showToast({
        title: '发送失败',
        icon: 'error'
      })
    } finally {
      wx.hideLoading()
    }
  },

  // 查看全部队友
  onViewAllPlayers() {
    wx.navigateTo({
      url: '/pages/players/players'
    })
  },

  // 活动点击
  onActivityTap(e) {
    const { activity } = e.currentTarget.dataset
    
    // 根据活动类型跳转到不同页面
    switch (activity.type) {
      case 'match':
        wx.navigateTo({
          url: `/pages/match/match?id=${activity.targetId}`
        })
        break
      case 'room':
        wx.navigateTo({
          url: `/pages/room/room?id=${activity.targetId}`
        })
        break
      case 'player':
        wx.navigateTo({
          url: `/pages/player/player?id=${activity.targetId}`
        })
        break
      default:
        wx.navigateTo({
          url: `/pages/activity/activity?id=${activity.id}`
        })
    }
  },

  // 查看全部活动
  onViewAllActivity() {
    wx.navigateTo({
      url: '/pages/activity/activity'
    })
  },

  // 下拉刷新
  onPullDownRefresh() {
    this.refreshData().finally(() => {
      wx.stopPullDownRefresh()
    })
  },

  // 上拉加载更多
  onReachBottom() {
    // 这里可以实现加载更多数据的逻辑
    console.log('Reached bottom')
  },

  // 页面分享
  onShareAppMessage() {
    return {
      title: 'NBA 2K 队友匹配 - 找到最佳队友',
      path: '/pages/index/index',
      imageUrl: '/images/share-cover.jpg'
    }
  },

  // 分享到朋友圈
  onShareTimeline() {
    return {
      title: 'NBA 2K 队友匹配 - 找到最佳队友',
      imageUrl: '/images/share-cover.jpg'
    }
  },

  // 工具方法
  getRoomStatusText(status) {
    const statusMap = {
      'active': '进行中',
      'waiting': '等待中',
      'full': '已满员'
    }
    return statusMap[status] || '未知'
  },

  getGameModeText(mode) {
    const modeMap = {
      'ranked': '排位赛',
      'casual': '休闲模式',
      'training': '训练模式',
      'street': '街头篮球',
      'pro': '职业联赛'
    }
    return modeMap[mode] || '未知模式'
  },

  // 模拟数据
  getMockRooms() {
    return [
      {
        id: '1',
        name: '高手对决房',
        status: 'active',
        statusText: '进行中',
        mode: 'ranked',
        modeText: '排位赛',
        currentPlayers: 8,
        maxPlayers: 10,
        tags: ['高手', '认真', '语音'],
        host: {
          name: '篮球大师',
          avatar: '/images/avatars/user1.jpg'
        },
        rating: 4.8
      },
      {
        id: '2',
        name: '新手友好房',
        status: 'waiting',
        statusText: '等待中',
        mode: 'casual',
        modeText: '休闲模式',
        currentPlayers: 4,
        maxPlayers: 8,
        tags: ['新手', '友好', '教学'],
        host: {
          name: '友善教练',
          avatar: '/images/avatars/user2.jpg'
        },
        rating: 4.6
      },
      {
        id: '3',
        name: '街头篮球',
        status: 'active',
        statusText: '进行中',
        mode: 'street',
        modeText: '街头篮球',
        currentPlayers: 6,
        maxPlayers: 6,
        tags: ['街头', '花式', '炫技'],
        host: {
          name: '街头王者',
          avatar: '/images/avatars/user3.jpg'
        },
        rating: 4.9
      }
    ]
  },

  getMockPlayers() {
    return [
      {
        id: '1',
        name: '科比布莱恩特',
        avatar: '/images/avatars/player1.jpg',
        level: 88,
        online: true,
        winRate: 78,
        rating: 4.8,
        isPro: true,
        positions: ['SG', 'SF']
      },
      {
        id: '2',
        name: '勒布朗詹姆斯',
        avatar: '/images/avatars/player2.jpg',
        level: 92,
        online: true,
        winRate: 82,
        rating: 4.9,
        isPro: true,
        positions: ['SF', 'PF']
      },
      {
        id: '3',
        name: '斯蒂芬库里',
        avatar: '/images/avatars/player3.jpg',
        level: 85,
        online: false,
        winRate: 75,
        rating: 4.7,
        isPro: false,
        positions: ['PG']
      },
      {
        id: '4',
        name: '凯文杜兰特',
        avatar: '/images/avatars/player4.jpg',
        level: 90,
        online: true,
        winRate: 80,
        rating: 4.8,
        isPro: true,
        positions: ['SF', 'PF']
      }
    ]
  },

  getMockActivity() {
    return [
      {
        id: '1',
        type: 'match',
        title: '匹配成功',
        description: '你已成功匹配到队友，快去开始游戏吧！',
        timeAgo: '5分钟前',
        targetId: 'match1'
      },
      {
        id: '2',
        type: 'room',
        title: '房间邀请',
        description: '篮球大师邀请你加入高手对决房',
        timeAgo: '10分钟前',
        targetId: 'room1'
      },
      {
        id: '3',
        type: 'player',
        title: '新队友',
        description: '科比布莱恩特关注了你',
        timeAgo: '1小时前',
        targetId: 'player1'
      },
      {
        id: '4',
        type: 'system',
        title: '系统通知',
        description: '你的等级已提升至88级',
        timeAgo: '2小时前',
        targetId: 'system1'
      },
      {
        id: '5',
        type: 'achievement',
        title: '成就解锁',
        description: '恭喜你解锁了"连胜王者"成就',
        timeAgo: '1天前',
        targetId: 'achievement1'
      }
    ]
  }
})