// NBA2K队友搜索器小程序主入口
App({
  // 全局数据
  globalData: {
    userInfo: null,
    token: null,
    socketConnected: false,
    currentRoom: null,
    apiBaseUrl: 'http://localhost:3001/api', // 本地开发环境
    socketUrl: 'ws://localhost:3002', // 本地开发环境
    version: '1.0.0'
  },

  // 小程序启动
  onLaunch: function(options) {
    console.log('NBA2K队友搜索器启动', options);
    
    // 检查更新
    this.checkForUpdate();
    
    // 初始化用户信息
    this.initUserInfo();
    
    // 初始化网络状态监听
    this.initNetworkListener();
  },

  // 小程序显示
  onShow: function(options) {
    console.log('小程序显示', options);
    
    // 重新连接WebSocket（如果需要）
    if (this.globalData.token && !this.globalData.socketConnected) {
      this.connectSocket();
    }
  },

  // 小程序隐藏
  onHide: function() {
    console.log('小程序隐藏');
    
    // 断开WebSocket连接
    if (this.globalData.socketConnected) {
      wx.closeSocket();
      this.globalData.socketConnected = false;
    }
  },

  // 检查小程序更新
  checkForUpdate: function() {
    if (wx.canIUse('getUpdateManager')) {
      const updateManager = wx.getUpdateManager();
      
      updateManager.onCheckForUpdate(function(res) {
        console.log('检查更新结果:', res.hasUpdate);
      });
      
      updateManager.onUpdateReady(function() {
        wx.showModal({
          title: '更新提示',
          content: '新版本已经准备好，是否重启应用？',
          success: function(res) {
            if (res.confirm) {
              updateManager.applyUpdate();
            }
          }
        });
      });
      
      updateManager.onUpdateFailed(function() {
        wx.showToast({
          title: '更新失败',
          icon: 'none'
        });
      });
    }
  },

  // 初始化用户信息
  initUserInfo: function() {
    // 从本地存储获取用户信息
    const userInfo = wx.getStorageSync('userInfo');
    const token = wx.getStorageSync('token');
    
    if (userInfo && token) {
      this.globalData.userInfo = userInfo;
      this.globalData.token = token;
    }
  },

  // 初始化网络状态监听
  initNetworkListener: function() {
    // 监听网络状态变化
    wx.onNetworkStatusChange((res) => {
      console.log('网络状态变化:', res);
      
      if (!res.isConnected) {
        wx.showToast({
          title: '网络连接断开',
          icon: 'none'
        });
      } else if (this.globalData.token) {
        // 网络恢复时重新连接
        this.connectSocket();
      }
    });
  },

  // 连接WebSocket
  connectSocket: function() {
    if (this.globalData.socketConnected) {
      return;
    }

    wx.connectSocket({
      url: this.globalData.socketUrl,
      header: {
        'Authorization': 'Bearer ' + this.globalData.token
      },
      success: () => {
        console.log('WebSocket连接成功');
      },
      fail: (err) => {
        console.error('WebSocket连接失败:', err);
      }
    });

    wx.onSocketOpen(() => {
      this.globalData.socketConnected = true;
      console.log('WebSocket连接已打开');
    });

    wx.onSocketClose(() => {
      this.globalData.socketConnected = false;
      console.log('WebSocket连接已关闭');
    });

    wx.onSocketError((err) => {
      console.error('WebSocket连接错误:', err);
      this.globalData.socketConnected = false;
    });
  },

  // 微信登录
  login: function() {
    return new Promise((resolve, reject) => {
      wx.login({
        success: (res) => {
          if (res.code) {
            // 发送code到后端换取token
            wx.request({
              url: this.globalData.apiBaseUrl + '/auth/wechat-login',
              method: 'POST',
              data: {
                code: res.code
              },
              success: (response) => {
                if (response.data.success) {
                  const { token, userInfo } = response.data.data;
                  
                  // 保存到全局数据
                  this.globalData.token = token;
                  this.globalData.userInfo = userInfo;
                  
                  // 保存到本地存储
                  wx.setStorageSync('token', token);
                  wx.setStorageSync('userInfo', userInfo);
                  
                  resolve({ token, userInfo });
                } else {
                  reject(new Error(response.data.message || '登录失败'));
                }
              },
              fail: (err) => {
                reject(err);
              }
            });
          } else {
            reject(new Error('获取微信登录code失败'));
          }
        },
        fail: (err) => {
          reject(err);
        }
      });
    });
  },

  // 退出登录
  logout: function() {
    // 清除全局数据
    this.globalData.userInfo = null;
    this.globalData.token = null;
    this.globalData.currentRoom = null;
    
    // 清除本地存储
    wx.removeStorageSync('userInfo');
    wx.removeStorageSync('token');
    
    // 断开WebSocket连接
    if (this.globalData.socketConnected) {
      wx.closeSocket();
      this.globalData.socketConnected = false;
    }
    
    // 跳转到登录页
    wx.reLaunch({
      url: '/pages/index/index'
    });
  },

  // 显示错误信息
  showError: function(message, duration = 2000) {
    wx.showToast({
      title: message || '操作失败',
      icon: 'none',
      duration: duration
    });
  },

  // 显示成功信息
  showSuccess: function(message, duration = 2000) {
    wx.showToast({
      title: message || '操作成功',
      icon: 'success',
      duration: duration
    });
  },

  // 显示加载中
  showLoading: function(title = '加载中...') {
    wx.showLoading({
      title: title,
      mask: true
    });
  },

  // 隐藏加载中
  hideLoading: function() {
    wx.hideLoading();
  }
});