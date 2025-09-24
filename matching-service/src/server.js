const { app, initializeApp } = require('./app');
const logger = require('./utils/logger');

// 从环境变量获取配置
const PORT = process.env.PORT || 3003;
const HOST = process.env.HOST || '0.0.0.0';
const NODE_ENV = process.env.NODE_ENV || 'development';

// 启动服务器
const startServer = async () => {
  try {
    // 初始化应用（数据库、Redis等）
    await initializeApp();
    
    // 启动HTTP服务器
    const server = app.listen(PORT, HOST, () => {
      logger.info(`🚀 匹配服务启动成功!`);
      logger.info(`📍 服务地址: http://${HOST}:${PORT}`);
      logger.info(`🌍 运行环境: ${NODE_ENV}`);
      logger.info(`⏰ 启动时间: ${new Date().toISOString()}`);
      logger.info(`🔧 进程ID: ${process.pid}`);
      
      // 输出可用的API端点
      logger.info('📋 可用的API端点:');
      logger.info(`   - 健康检查: http://${HOST}:${PORT}/api/health`);
      logger.info(`   - 服务状态: http://${HOST}:${PORT}/api/status`);
      logger.info(`   - 队伍管理: http://${HOST}:${PORT}/api/teams`);
      logger.info(`   - 匹配功能: http://${HOST}:${PORT}/api/matching`);
    });

    // 设置服务器超时
    server.timeout = 30000; // 30秒
    server.keepAliveTimeout = 65000; // 65秒
    server.headersTimeout = 66000; // 66秒

    // 处理服务器错误
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        logger.error(`❌ 端口 ${PORT} 已被占用`);
        process.exit(1);
      } else if (error.code === 'EACCES') {
        logger.error(`❌ 没有权限绑定端口 ${PORT}`);
        process.exit(1);
      } else {
        logger.error('❌ 服务器启动失败:', error);
        process.exit(1);
      }
    });

    // 优雅关闭处理
    const gracefulShutdown = async (signal) => {
      logger.info(`📨 收到 ${signal} 信号，开始优雅关闭...`);
      
      // 停止接收新连接
      server.close(async (err) => {
        if (err) {
          logger.error('❌ 关闭HTTP服务器时发生错误:', err);
          return process.exit(1);
        }
        
        logger.info('✅ HTTP服务器已关闭');
        
        try {
          // 关闭数据库连接
          const databaseConfig = require('./config/database');
          await databaseConfig.disconnect();
          logger.info('✅ 数据库连接已关闭');
          
          // 关闭Redis连接
          const redisClient = require('./config/redis');
          await redisClient.disconnect();
          logger.info('✅ Redis连接已关闭');
          
          // 停止匹配服务
          const matchingService = require('./services/matchingService');
          matchingService.stopAutoMatching();
          logger.info('✅ 匹配服务已停止');
          
          logger.info('🎉 优雅关闭完成');
          process.exit(0);
        } catch (error) {
          logger.error('❌ 优雅关闭过程中发生错误:', error);
          process.exit(1);
        }
      });

      // 设置强制关闭超时
      setTimeout(() => {
        logger.error('⏰ 优雅关闭超时，强制退出');
        process.exit(1);
      }, 30000); // 30秒后强制退出
    };

    // 监听关闭信号
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // 全局异常处理
    process.on('uncaughtException', (error) => {
      logger.error('💥 未捕获的异常:', error);
      logger.error('Stack trace:', error.stack);
      
      // 尝试优雅关闭
      gracefulShutdown('uncaughtException');
    });

    process.on('unhandledRejection', (reason, promise) => {
      logger.error('💥 未处理的Promise拒绝:', reason);
      logger.error('Promise:', promise);
      
      // 尝试优雅关闭
      gracefulShutdown('unhandledRejection');
    });

    // 内存使用监控
    if (NODE_ENV === 'development') {
      setInterval(() => {
        const memUsage = process.memoryUsage();
        const formatBytes = (bytes) => Math.round(bytes / 1024 / 1024 * 100) / 100;
        
        logger.debug(`📊 内存使用情况: RSS: ${formatBytes(memUsage.rss)}MB, Heap Used: ${formatBytes(memUsage.heapUsed)}MB, Heap Total: ${formatBytes(memUsage.heapTotal)}MB`);
      }, 60000); // 每分钟记录一次
    }

    // 导出server实例供测试使用
    global.server = server;
    
    return server;
    
  } catch (error) {
    logger.error('❌ 服务器启动失败:', error);
    logger.error('Stack trace:', error.stack);
    process.exit(1);
  }
};

// 如果直接运行此文件，则启动服务器
if (require.main === module) {
  startServer().catch((error) => {
    logger.error('❌ 启动服务器时发生未处理的错误:', error);
    process.exit(1);
  });
}

module.exports = { startServer };