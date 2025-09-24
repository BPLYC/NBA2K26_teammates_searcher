// 加载环境变量
require('dotenv').config();

const { server, initializeApp } = require('./app');
const logger = require('./utils/logger');

// 服务器配置
const PORT = process.env.PORT || 3002;
const HOST = process.env.HOST || '0.0.0.0';

// 启动服务器函数
const startServer = async () => {
  try {
    logger.info('正在启动聊天服务...', {
      port: PORT,
      host: HOST,
      environment: process.env.NODE_ENV || 'development',
      version: process.env.npm_package_version || '1.0.0'
    });

    // 初始化应用
    await initializeApp();

    // 启动HTTP服务器
    const httpServer = server.listen(PORT, HOST, () => {
      logger.info('聊天服务启动成功', {
        port: PORT,
        host: HOST,
        environment: process.env.NODE_ENV || 'development',
        version: process.env.npm_package_version || '1.0.0',
        pid: process.pid,
        uptime: process.uptime()
      });

      // 输出服务信息
      console.log(`
╔══════════════════════════════════════════════════════════════╗
║                    NBA 2K 队友匹配聊天服务                    ║
╠══════════════════════════════════════════════════════════════╣
║ 服务状态: 运行中                                              ║
║ 监听地址: http://${HOST}:${PORT}                              ║
║ 环境模式: ${(process.env.NODE_ENV || 'development').padEnd(10)} ║
║ 服务版本: ${(process.env.npm_package_version || '1.0.0').padEnd(10)} ║
║ 进程 ID: ${process.pid.toString().padEnd(11)} ║
║ Node版本: ${process.version.padEnd(10)} ║
╠══════════════════════════════════════════════════════════════╣
║ API 端点:                                                    ║
║ • 健康检查: GET  /health                                     ║
║ • 服务状态: GET  /status                                     ║
║ • API文档:  GET  /api/v1                                     ║
║ • 聊天API:  POST /api/v1/chat/*                              ║
║ • WebSocket: ws://${HOST}:${PORT}/socket.io                  ║
╚══════════════════════════════════════════════════════════════╝
      `);
    });

    // 设置服务器超时
    httpServer.timeout = parseInt(process.env.SERVER_TIMEOUT) || 30000;
    httpServer.keepAliveTimeout = parseInt(process.env.KEEP_ALIVE_TIMEOUT) || 5000;
    httpServer.headersTimeout = parseInt(process.env.HEADERS_TIMEOUT) || 6000;

    // 服务器错误处理
    httpServer.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        logger.error(`端口 ${PORT} 已被占用`, {
          port: PORT,
          error: error.message
        });
        process.exit(1);
      } else if (error.code === 'EACCES') {
        logger.error(`没有权限绑定端口 ${PORT}`, {
          port: PORT,
          error: error.message
        });
        process.exit(1);
      } else {
        logger.error('服务器启动错误', {
          error: error.message,
          stack: error.stack,
          code: error.code
        });
        process.exit(1);
      }
    });

    // 服务器关闭处理
    httpServer.on('close', () => {
      logger.info('HTTP服务器已关闭');
    });

    // 客户端连接处理
    httpServer.on('connection', (socket) => {
      logger.debug('新的客户端连接', {
        remoteAddress: socket.remoteAddress,
        remotePort: socket.remotePort
      });

      // 设置socket超时
      socket.setTimeout(parseInt(process.env.SOCKET_TIMEOUT) || 30000);
      
      socket.on('timeout', () => {
        logger.warn('客户端连接超时', {
          remoteAddress: socket.remoteAddress,
          remotePort: socket.remotePort
        });
        socket.destroy();
      });

      socket.on('error', (error) => {
        logger.error('客户端连接错误', {
          error: error.message,
          remoteAddress: socket.remoteAddress,
          remotePort: socket.remotePort
        });
      });

      socket.on('close', () => {
        logger.debug('客户端连接关闭', {
          remoteAddress: socket.remoteAddress,
          remotePort: socket.remotePort
        });
      });
    });

    return httpServer;
  } catch (error) {
    logger.error('服务器启动失败', {
      error: error.message,
      stack: error.stack,
      port: PORT,
      host: HOST
    });
    process.exit(1);
  }
};

// 服务器健康检查
const healthCheck = () => {
  const memUsage = process.memoryUsage();
  const cpuUsage = process.cpuUsage();
  
  return {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: {
      rss: Math.round(memUsage.rss / 1024 / 1024),
      heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
      heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
      external: Math.round(memUsage.external / 1024 / 1024)
    },
    cpu: {
      user: cpuUsage.user,
      system: cpuUsage.system
    },
    version: process.version,
    platform: process.platform,
    arch: process.arch,
    pid: process.pid
  };
};

// 定期健康检查
setInterval(() => {
  const health = healthCheck();
  logger.system('服务器健康检查', health);
}, 300000); // 每5分钟检查一次

// 性能监控
const performanceMonitor = () => {
  const startUsage = process.cpuUsage();
  const startTime = process.hrtime();

  return () => {
    const cpuUsage = process.cpuUsage(startUsage);
    const diff = process.hrtime(startTime);
    const elapsed = diff[0] * 1000 + diff[1] * 1e-6; // 转换为毫秒

    return {
      elapsed,
      cpu: {
        user: cpuUsage.user / 1000, // 转换为毫秒
        system: cpuUsage.system / 1000
      }
    };
  };
};

// 全局异常处理
process.on('uncaughtException', (error) => {
  logger.error('未捕获的异常', {
    error: error.message,
    stack: error.stack
  });
  
  // 不立即退出，记录错误并继续运行
  console.error('未捕获的异常:', error.message);
  console.error('堆栈:', error.stack);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('未处理的Promise拒绝', {
    reason: reason,
    promise: promise
  });
  
  // 不立即退出，记录错误并继续运行
  console.error('未处理的Promise拒绝:', reason);
  console.error('Promise:', promise);
});

// 进程退出处理
process.on('exit', (code) => {
  logger.info('进程退出', {
    code,
    uptime: process.uptime(),
    memoryUsage: process.memoryUsage()
  });
});

// 如果直接运行此文件，则启动服务器
if (require.main === module) {
  startServer().catch((error) => {
    logger.error('启动服务器失败', {
      error: error.message,
      stack: error.stack
    });
    process.exit(1);
  });
}

module.exports = {
  startServer,
  healthCheck,
  performanceMonitor
};