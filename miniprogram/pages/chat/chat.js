// pages/chat/chat.js
const app = getApp();
const { request } = require('../../utils/request');
const { formatTime, formatRelativeTime } = require('../../utils/util');

Page({
  data: {
    // 聊天基本信息
    chatId: '',
    chatType: 'private', // private, group, room
    chatTitle: '',
    chatSubtitle: '',
    isOnline: false,
    
    // 消息列表
    messages: [],
    hasMore: true,
    loading: false,
    loadingMore: false,
    
    // 输入相关
    inputText: '',
    inputMode: 'text', // text, voice
    isRecording: false,
    recordingTime: 0,
    showPanel: false,
    
    // 连接状态
    connected: true,
    reconnecting: false,
    
    // 更多菜单
    showMoreMenu: false,
    
    // 语音录制
    showRecordingModal: false,
    recordingHint: '按住说话',
    
    // 分页
    page: 1,
    pageSize: 20,
    
    // 用户信息
    userInfo: null,
    
    // WebSocket
    socketTask: null,
    heartbeatTimer: null,
    reconnectTimer: null,
    reconnectCount: 0,
    maxReconnectCount: 5
  },

  onLoad(options) {
    console.log('Chat page loaded with options:', options);
    
    // 获取聊天参数
    const { chatId, type = 'private', title = '聊天', userId, roomId } = options;
    
    this.setData({
      chatId,
      chatType: type,
      chatTitle: title,
      chatSubtitle: this.getChatSubtitle(type, options)
    });
    
    // 初始化
    this.initChat();
  },

  onShow() {
    // 页面显示时重新连接
    if (this.data.chatId && !this.data.socketTask) {
      this.connectWebSocket();
    }
  },

  onHide() {
    // 页面隐藏时保持连接
  },

  onUnload() {
    // 页面卸载时断开连接
    this.disconnectWebSocket();
    this.clearTimers();
  },

  // 初始化聊天
  async initChat() {
    try {
      // 获取用户信息
      const userInfo = app.globalData.userInfo || wx.getStorageSync('userInfo');
      this.setData({ userInfo });
      
      // 加载历史消息
      await this.loadMessages();
      
      // 连接WebSocket
      this.connectWebSocket();
      
      // 滚动到底部
      this.scrollToBottom();
      
    } catch (error) {
      console.error('初始化聊天失败:', error);
      wx.showToast({
        title: '初始化失败',
        icon: 'error'
      });
    }
  },

  // 获取聊天副标题
  getChatSubtitle(type, options) {
    switch (type) {
      case 'private':
        return '私聊';
      case 'group':
        return `群聊 · ${options.memberCount || 0}人`;
      case 'room':
        return `房间 · ${options.gameType || 'NBA2K'}`;
      default:
        return '';
    }
  },

  // 加载消息
  async loadMessages(loadMore = false) {
    if (this.data.loading || (loadMore && !this.data.hasMore)) {
      return;
    }

    this.setData({
      loading: !loadMore,
      loadingMore: loadMore
    });

    try {
      const page = loadMore ? this.data.page + 1 : 1;
      
      const response = await request({
        url: `/api/chat/${this.data.chatId}/messages`,
        method: 'GET',
        data: {
          page,
          pageSize: this.data.pageSize,
          type: this.data.chatType
        }
      });

      if (response.success) {
        const newMessages = this.processMessages(response.data.messages || []);
        
        this.setData({
          messages: loadMore ? [...newMessages, ...this.data.messages] : newMessages,
          hasMore: response.data.hasMore || false,
          page: page,
          loading: false,
          loadingMore: false
        });

        if (!loadMore) {
          this.scrollToBottom();
        }
      } else {
        throw new Error(response.message || '加载消息失败');
      }
    } catch (error) {
      console.error('加载消息失败:', error);
      
      // 使用模拟数据
      if (!loadMore) {
        this.setData({
          messages: this.getMockMessages(),
          hasMore: false,
          loading: false,
          loadingMore: false
        });
        this.scrollToBottom();
      } else {
        this.setData({
          loading: false,
          loadingMore: false
        });
      }
      
      wx.showToast({
        title: '加载失败',
        icon: 'error'
      });
    }
  },

  // 处理消息数据
  processMessages(messages) {
    return messages.map(msg => ({
      ...msg,
      id: msg.id || msg._id || Date.now() + Math.random(),
      timestamp: msg.timestamp || msg.createdAt || Date.now(),
      formattedTime: this.formatMessageTime(msg.timestamp || msg.createdAt),
      isSent: msg.senderId === (this.data.userInfo?.id || this.data.userInfo?._id),
      status: msg.status || 'sent'
    })).sort((a, b) => a.timestamp - b.timestamp);
  },

  // 格式化消息时间
  formatMessageTime(timestamp) {
    const now = Date.now();
    const msgTime = new Date(timestamp).getTime();
    const diff = now - msgTime;
    
    if (diff < 60000) { // 1分钟内
      return '刚刚';
    } else if (diff < 3600000) { // 1小时内
      return `${Math.floor(diff / 60000)}分钟前`;
    } else if (diff < 86400000) { // 24小时内
      return formatTime(new Date(timestamp), 'HH:mm');
    } else {
      return formatTime(new Date(timestamp), 'MM-dd HH:mm');
    }
  },

  // 连接WebSocket
  connectWebSocket() {
    if (this.data.socketTask) {
      return;
    }

    const token = wx.getStorageSync('token');
    if (!token) {
      console.error('未找到token，无法连接WebSocket');
      return;
    }

    try {
      const socketTask = wx.connectSocket({
        url: `ws://localhost:3001/ws?token=${token}&chatId=${this.data.chatId}`,
        success: () => {
          console.log('WebSocket连接成功');
        },
        fail: (error) => {
          console.error('WebSocket连接失败:', error);
          this.handleConnectionError();
        }
      });

      socketTask.onOpen(() => {
        console.log('WebSocket连接已打开');
        this.setData({
          connected: true,
          reconnecting: false,
          reconnectCount: 0
        });
        
        this.startHeartbeat();
        
        // 发送加入聊天消息
        this.sendSocketMessage({
          type: 'join',
          chatId: this.data.chatId,
          chatType: this.data.chatType
        });
      });

      socketTask.onMessage((res) => {
        try {
          const data = JSON.parse(res.data);
          this.handleSocketMessage(data);
        } catch (error) {
          console.error('解析WebSocket消息失败:', error);
        }
      });

      socketTask.onError((error) => {
        console.error('WebSocket错误:', error);
        this.handleConnectionError();
      });

      socketTask.onClose(() => {
        console.log('WebSocket连接已关闭');
        this.setData({
          connected: false,
          socketTask: null
        });
        
        this.stopHeartbeat();
        this.scheduleReconnect();
      });

      this.setData({ socketTask });
      
    } catch (error) {
      console.error('创建WebSocket连接失败:', error);
      this.handleConnectionError();
    }
  },

  // 断开WebSocket连接
  disconnectWebSocket() {
    if (this.data.socketTask) {
      this.data.socketTask.close();
      this.setData({ socketTask: null });
    }
    
    this.stopHeartbeat();
    this.clearReconnectTimer();
  },

  // 处理WebSocket消息
  handleSocketMessage(data) {
    console.log('收到WebSocket消息:', data);
    
    switch (data.type) {
      case 'message':
        this.handleNewMessage(data.message);
        break;
      case 'status':
        this.handleMessageStatus(data);
        break;
      case 'typing':
        this.handleTypingStatus(data);
        break;
      case 'online':
        this.handleOnlineStatus(data);
        break;
      case 'pong':
        // 心跳响应
        break;
      default:
        console.log('未知消息类型:', data.type);
    }
  },

  // 处理新消息
  handleNewMessage(message) {
    const processedMessage = this.processMessages([message])[0];
    
    this.setData({
      messages: [...this.data.messages, processedMessage]
    });
    
    // 如果不是自己发送的消息，播放提示音
    if (!processedMessage.isSent) {
      wx.playBackgroundAudio({
        dataUrl: '/assets/sounds/message.mp3'
      }).catch(() => {
        // 忽略播放失败
      });
    }
    
    this.scrollToBottom();
  },

  // 处理消息状态
  handleMessageStatus(data) {
    const { messageId, status } = data;
    
    this.setData({
      messages: this.data.messages.map(msg => 
        msg.id === messageId ? { ...msg, status } : msg
      )
    });
  },

  // 处理打字状态
  handleTypingStatus(data) {
    // TODO: 实现打字状态显示
    console.log('打字状态:', data);
  },

  // 处理在线状态
  handleOnlineStatus(data) {
    this.setData({
      isOnline: data.online
    });
  },

  // 发送WebSocket消息
  sendSocketMessage(data) {
    if (this.data.socketTask && this.data.connected) {
      this.data.socketTask.send({
        data: JSON.stringify(data)
      });
    }
  },

  // 开始心跳
  startHeartbeat() {
    this.stopHeartbeat();
    
    this.data.heartbeatTimer = setInterval(() => {
      this.sendSocketMessage({ type: 'ping' });
    }, 30000); // 30秒心跳
  },

  // 停止心跳
  stopHeartbeat() {
    if (this.data.heartbeatTimer) {
      clearInterval(this.data.heartbeatTimer);
      this.data.heartbeatTimer = null;
    }
  },

  // 处理连接错误
  handleConnectionError() {
    this.setData({
      connected: false,
      reconnecting: true
    });
  },

  // 安排重连
  scheduleReconnect() {
    if (this.data.reconnectCount >= this.data.maxReconnectCount) {
      console.log('达到最大重连次数，停止重连');
      this.setData({ reconnecting: false });
      return;
    }

    this.clearReconnectTimer();
    
    const delay = Math.min(1000 * Math.pow(2, this.data.reconnectCount), 30000);
    
    this.data.reconnectTimer = setTimeout(() => {
      console.log(`第${this.data.reconnectCount + 1}次重连`);
      this.setData({
        reconnectCount: this.data.reconnectCount + 1
      });
      this.connectWebSocket();
    }, delay);
  },

  // 清除重连定时器
  clearReconnectTimer() {
    if (this.data.reconnectTimer) {
      clearTimeout(this.data.reconnectTimer);
      this.data.reconnectTimer = null;
    }
  },

  // 清除所有定时器
  clearTimers() {
    this.stopHeartbeat();
    this.clearReconnectTimer();
  },

  // 发送消息
  async sendMessage(content, type = 'text') {
    if (!content || !content.trim()) {
      return;
    }

    const message = {
      id: Date.now() + Math.random(),
      chatId: this.data.chatId,
      senderId: this.data.userInfo?.id || this.data.userInfo?._id,
      senderName: this.data.userInfo?.nickname || '我',
      senderAvatar: this.data.userInfo?.avatar || '/assets/images/default-avatar.png',
      content: content.trim(),
      type,
      timestamp: Date.now(),
      formattedTime: '发送中...',
      isSent: true,
      status: 'sending'
    };

    // 添加到消息列表
    this.setData({
      messages: [...this.data.messages, message]
    });
    
    this.scrollToBottom();

    try {
      // 通过WebSocket发送
      this.sendSocketMessage({
        type: 'message',
        message: {
          chatId: this.data.chatId,
          content: message.content,
          type: message.type,
          timestamp: message.timestamp
        }
      });

      // 更新消息状态
      this.updateMessageStatus(message.id, 'sent');
      
    } catch (error) {
      console.error('发送消息失败:', error);
      this.updateMessageStatus(message.id, 'failed');
    }
  },

  // 更新消息状态
  updateMessageStatus(messageId, status) {
    this.setData({
      messages: this.data.messages.map(msg => {
        if (msg.id === messageId) {
          return {
            ...msg,
            status,
            formattedTime: status === 'failed' ? '发送失败' : this.formatMessageTime(msg.timestamp)
          };
        }
        return msg;
      })
    });
  },

  // 重发消息
  onRetryMessage(e) {
    const { messageId } = e.currentTarget.dataset;
    const message = this.data.messages.find(msg => msg.id === messageId);
    
    if (message) {
      this.updateMessageStatus(messageId, 'sending');
      this.sendMessage(message.content, message.type);
    }
  },

  // 输入框内容变化
  onInputChange(e) {
    this.setData({
      inputText: e.detail.value
    });
    
    // 发送打字状态
    this.sendSocketMessage({
      type: 'typing',
      chatId: this.data.chatId,
      typing: e.detail.value.length > 0
    });
  },

  // 发送文本消息
  onSendText() {
    const content = this.data.inputText.trim();
    if (!content) {
      return;
    }

    this.sendMessage(content, 'text');
    this.setData({ inputText: '' });
  },

  // 切换输入模式
  onSwitchMode() {
    this.setData({
      inputMode: this.data.inputMode === 'text' ? 'voice' : 'text'
    });
  },

  // 切换扩展面板
  onTogglePanel() {
    this.setData({
      showPanel: !this.data.showPanel
    });
  },

  // 开始录音
  onStartRecord() {
    wx.getSetting({
      success: (res) => {
        if (!res.authSetting['scope.record']) {
          wx.authorize({
            scope: 'scope.record',
            success: () => {
              this.startRecording();
            },
            fail: () => {
              wx.showModal({
                title: '需要录音权限',
                content: '请在设置中开启录音权限',
                showCancel: false
              });
            }
          });
        } else {
          this.startRecording();
        }
      }
    });
  },

  // 开始录音
  startRecording() {
    const recorderManager = wx.getRecorderManager();
    
    recorderManager.start({
      duration: 60000, // 最长60秒
      sampleRate: 16000,
      numberOfChannels: 1,
      encodeBitRate: 96000,
      format: 'mp3'
    });

    this.setData({
      isRecording: true,
      showRecordingModal: true,
      recordingTime: 0
    });

    // 录音时长计时
    this.recordingTimer = setInterval(() => {
      this.setData({
        recordingTime: this.data.recordingTime + 1
      });
    }, 1000);

    recorderManager.onStop((res) => {
      this.handleRecordingStop(res);
    });

    recorderManager.onError((error) => {
      console.error('录音失败:', error);
      this.stopRecording();
      wx.showToast({
        title: '录音失败',
        icon: 'error'
      });
    });
  },

  // 停止录音
  onStopRecord() {
    this.stopRecording();
  },

  // 停止录音
  stopRecording() {
    const recorderManager = wx.getRecorderManager();
    recorderManager.stop();
    
    this.setData({
      isRecording: false,
      showRecordingModal: false
    });
    
    if (this.recordingTimer) {
      clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
  },

  // 处理录音结束
  handleRecordingStop(res) {
    if (res.duration < 1000) {
      wx.showToast({
        title: '录音时间太短',
        icon: 'none'
      });
      return;
    }

    // TODO: 上传语音文件并发送语音消息
    console.log('录音结果:', res);
    
    // 模拟发送语音消息
    this.sendMessage(`[语音消息 ${Math.ceil(res.duration / 1000)}秒]`, 'voice');
  },

  // 选择图片
  onChooseImage() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        // TODO: 上传图片并发送图片消息
        console.log('选择图片:', res);
        this.sendMessage('[图片消息]', 'image');
        this.setData({ showPanel: false });
      }
    });
  },

  // 选择位置
  onChooseLocation() {
    wx.chooseLocation({
      success: (res) => {
        // TODO: 发送位置消息
        console.log('选择位置:', res);
        this.sendMessage(`[位置] ${res.name}`, 'location');
        this.setData({ showPanel: false });
      }
    });
  },

  // 发送游戏邀请
  onSendInvitation() {
    // TODO: 发送游戏邀请
    this.sendMessage('[游戏邀请] 一起来打NBA2K吧！', 'invitation');
    this.setData({ showPanel: false });
  },

  // 处理邀请响应
  onInvitationResponse(e) {
    const { messageId, action } = e.currentTarget.dataset;
    
    // TODO: 处理邀请接受/拒绝
    console.log('邀请响应:', messageId, action);
    
    wx.showToast({
      title: action === 'accept' ? '已接受邀请' : '已拒绝邀请',
      icon: 'success'
    });
  },

  // 加载更多消息
  onLoadMore() {
    this.loadMessages(true);
  },

  // 滚动到底部
  scrollToBottom() {
    this.setData({
      scrollToView: `message-${this.data.messages.length - 1}`
    });
  },

  // 返回上一页
  onBack() {
    wx.navigateBack();
  },

  // 显示更多菜单
  onShowMoreMenu() {
    this.setData({
      showMoreMenu: true
    });
  },

  // 隐藏更多菜单
  onHideMoreMenu() {
    this.setData({
      showMoreMenu: false
    });
  },

  // 查看聊天信息
  onViewChatInfo() {
    // TODO: 跳转到聊天信息页面
    console.log('查看聊天信息');
    this.setData({ showMoreMenu: false });
  },

  // 清空聊天记录
  onClearMessages() {
    wx.showModal({
      title: '确认清空',
      content: '确定要清空聊天记录吗？',
      success: (res) => {
        if (res.confirm) {
          this.setData({
            messages: [],
            showMoreMenu: false
          });
          
          wx.showToast({
            title: '已清空',
            icon: 'success'
          });
        }
      }
    });
  },

  // 获取模拟消息数据
  getMockMessages() {
    const now = Date.now();
    const userInfo = this.data.userInfo || {};
    
    return [
      {
        id: '1',
        senderId: 'other',
        senderName: '队友小王',
        senderAvatar: '/assets/images/avatar1.png',
        content: '嗨！准备好一起打NBA2K了吗？',
        type: 'text',
        timestamp: now - 300000,
        formattedTime: '5分钟前',
        isSent: false,
        status: 'read'
      },
      {
        id: '2',
        senderId: userInfo.id || 'me',
        senderName: userInfo.nickname || '我',
        senderAvatar: userInfo.avatar || '/assets/images/default-avatar.png',
        content: '当然！我已经准备好了，什么时候开始？',
        type: 'text',
        timestamp: now - 240000,
        formattedTime: '4分钟前',
        isSent: true,
        status: 'read'
      },
      {
        id: '3',
        senderId: 'other',
        senderName: '队友小王',
        senderAvatar: '/assets/images/avatar1.png',
        content: '现在就可以开始，我创建一个房间',
        type: 'text',
        timestamp: now - 180000,
        formattedTime: '3分钟前',
        isSent: false,
        status: 'read'
      },
      {
        id: '4',
        senderId: 'other',
        senderName: '队友小王',
        senderAvatar: '/assets/images/avatar1.png',
        content: '[游戏邀请] 一起来打NBA2K吧！',
        type: 'invitation',
        timestamp: now - 120000,
        formattedTime: '2分钟前',
        isSent: false,
        status: 'pending',
        invitationData: {
          gameType: 'NBA2K',
          mode: '1v1',
          roomId: 'room123',
          status: 'pending'
        }
      }
    ];
  }
});