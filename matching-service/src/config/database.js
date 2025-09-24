const mongoose = require('mongoose');
const logger = require('../utils/logger');

class Database {
  constructor() {
    this.connection = null;
    this.isConnected = false;
  }

  /**
   * 连接到MongoDB数据库
   */
  async connect() {
    try {
      const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/nba2k_matching';
      
      const options = {
        useNewUrlParser: true,
        useUnifiedTopology: true,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
        bufferCommands: false,
        autoIndex: process.env.NODE_ENV !== 'production'
      };

      this.connection = await mongoose.connect(mongoUri, options);
      this.isConnected = true;

      logger.info('Connected to MongoDB successfully', {
        host: this.connection.connection.host,
        port: this.connection.connection.port,
        database: this.connection.connection.name
      });

      // 监听连接事件
      this.setupEventListeners();

    } catch (error) {
      logger.error('Failed to connect to MongoDB', { 
        error: error.message,
        stack: error.stack 
      });
      throw error;
    }
  }

  /**
   * 设置数据库连接事件监听器
   */
  setupEventListeners() {
    const db = mongoose.connection;

    db.on('error', (error) => {
      logger.error('MongoDB connection error', { error: error.message });
      this.isConnected = false;
    });

    db.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
      this.isConnected = false;
    });

    db.on('reconnected', () => {
      logger.info('MongoDB reconnected');
      this.isConnected = true;
    });

    db.on('close', () => {
      logger.info('MongoDB connection closed');
      this.isConnected = false;
    });

    // 处理应用程序终止
    process.on('SIGINT', this.gracefulClose.bind(this));
    process.on('SIGTERM', this.gracefulClose.bind(this));
  }

  /**
   * 优雅关闭数据库连接
   */
  async gracefulClose() {
    try {
      if (this.connection) {
        await mongoose.connection.close();
        logger.info('MongoDB connection closed through app termination');
        this.isConnected = false;
      }
    } catch (error) {
      logger.error('Error closing MongoDB connection', { error: error.message });
    }
  }

  /**
   * 检查数据库连接状态
   */
  isHealthy() {
    return this.isConnected && mongoose.connection.readyState === 1;
  }

  /**
   * 获取数据库连接信息
   */
  getConnectionInfo() {
    if (!this.connection) {
      return null;
    }

    return {
      host: this.connection.connection.host,
      port: this.connection.connection.port,
      database: this.connection.connection.name,
      readyState: mongoose.connection.readyState,
      isConnected: this.isConnected
    };
  }
}

// 创建单例实例
const database = new Database();

module.exports = database;