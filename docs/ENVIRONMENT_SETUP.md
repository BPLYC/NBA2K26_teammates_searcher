# NBA2K队友搜索器 - 环境配置指南

## 🚀 快速开始

### 自动化安装（推荐）

1. **运行自动化脚本**：
   ```bash
   # Windows 用户
   右键点击 setup.bat -> 以管理员身份运行
   
   # 或在 PowerShell 中运行
   .\setup.bat
   ```

2. **按照脚本提示完成配置**

### 手动安装

如果自动化脚本无法运行，请按照以下步骤手动配置：

## 📋 环境要求

### 必需软件

| 软件 | 版本要求 | 下载地址 | 说明 |
|------|----------|----------|------|
| Node.js | >= 16.0.0 | https://nodejs.org/zh-cn/ | JavaScript 运行环境 |
| npm | >= 8.0.0 | 随 Node.js 安装 | 包管理器 |
| Docker Desktop | >= 4.0.0 | https://www.docker.com/products/docker-desktop/ | 容器化平台 |
| 微信开发者工具 | 最新版 | https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html | 小程序开发 |

### 可选软件

| 软件 | 说明 | 下载地址 |
|------|------|----------|
| MongoDB Compass | 数据库可视化工具 | https://www.mongodb.com/products/compass |
| Redis Desktop Manager | Redis 可视化工具 | https://github.com/uglide/RedisDesktopManager |
| Postman | API 测试工具 | https://www.postman.com/downloads/ |

## 🔧 安装步骤

### 1. 安装 Node.js

1. 访问 [Node.js 官网](https://nodejs.org/zh-cn/)
2. 下载 LTS 版本（推荐 18.x 或 20.x）
3. 运行安装程序，保持默认设置
4. 验证安装：
   ```bash
   node --version
   npm --version
   ```

### 2. 安装 Docker Desktop

1. 访问 [Docker Desktop 官网](https://www.docker.com/products/docker-desktop/)
2. 下载适合您操作系统的版本
3. 运行安装程序
4. 启动 Docker Desktop
5. 验证安装：
   ```bash
   docker --version
   docker-compose --version
   ```

### 3. 安装项目依赖

```bash
# 进入项目根目录
cd d:\nba2kteammates_searcher

# 安装根目录依赖
npm install

# 安装各服务依赖
cd user-service && npm install && cd ..
cd matching-service && npm install && cd ..
cd chat-service && npm install && cd ..
```

## ⚙️ 环境配置

### 1. 创建环境变量文件

```bash
# 复制环境变量模板
copy .env.example .env
copy user-service\.env.example user-service\.env
copy matching-service\.env.example matching-service\.env
copy chat-service\.env.example chat-service\.env
```

### 2. 配置环境变量

编辑 `.env` 文件：

```bash
# 数据库配置
MONGODB_URI=mongodb://localhost:27017/nba2k_teammates
REDIS_URL=redis://localhost:6379

# JWT配置
JWT_SECRET=your_super_secret_jwt_key_here_change_this_in_production
JWT_EXPIRES_IN=7d

# 微信小程序配置
WECHAT_APP_ID=your_wechat_app_id_here
WECHAT_APP_SECRET=your_wechat_app_secret_here

# 服务端口配置
USER_SERVICE_PORT=3001
MATCHING_SERVICE_PORT=3002
CHAT_SERVICE_PORT=3003

# 文件上传配置
UPLOAD_PATH=./uploads
MAX_FILE_SIZE=10485760

# 环境配置
NODE_ENV=development
```

### 3. 微信小程序配置

1. **获取 AppID 和 AppSecret**：
   - 登录 [微信公众平台](https://mp.weixin.qq.com)
   - 进入小程序管理后台
   - 在"开发" -> "开发管理" -> "开发设置"中获取

2. **配置服务器域名**：
   - 在"开发" -> "开发管理" -> "开发设置" -> "服务器域名"中配置：
   ```
   request合法域名: https://your-domain.com
   socket合法域名: wss://your-domain.com
   uploadFile合法域名: https://your-domain.com
   downloadFile合法域名: https://your-domain.com
   ```

3. **更新小程序配置**：
   编辑 `miniprogram/app.js`：
   ```javascript
   globalData: {
     apiBaseUrl: 'http://localhost:3001/api', // 开发环境
     socketUrl: 'ws://localhost:3003', // 开发环境
     // 生产环境使用 https 和 wss
   }
   ```

## 🚀 启动服务

### 方式一：使用 npm 脚本（开发环境）

```bash
# 启动数据库服务
docker-compose up -d mongo redis

# 启动后端服务（需要开启多个终端）
npm run dev:user      # 用户服务 (端口3001)
npm run dev:matching  # 匹配服务 (端口3002)
npm run dev:chat      # 聊天服务 (端口3003)
```

### 方式二：使用 Docker Compose（推荐）

```bash
# 启动所有服务
docker-compose up -d

# 查看服务状态
docker-compose ps

# 查看日志
docker-compose logs -f
```

### 方式三：微信小程序开发

1. 打开微信开发者工具
2. 选择"导入项目"
3. 选择 `miniprogram` 目录
4. 填入 AppID
5. 点击"导入"

## 🧪 验证安装

### 1. 检查服务状态

```bash
# 检查后端服务
curl http://localhost:3001/health  # 用户服务
curl http://localhost:3002/health  # 匹配服务
curl http://localhost:3003/health  # 聊天服务

# 检查数据库连接
docker-compose exec mongo mongosh --eval "db.adminCommand('ismaster')"
docker-compose exec redis redis-cli ping
```

### 2. 运行测试

```bash
# 运行所有测试
npm test

# 运行特定服务测试
npm run test:user
npm run test:matching
npm run test:chat
```

### 3. 检查微信小程序

1. 在微信开发者工具中点击"编译"
2. 检查控制台是否有错误
3. 在模拟器中测试基本功能

## 🔍 故障排除

### 常见问题

#### 1. Node.js 未找到
```
'node' 不是内部或外部命令
```
**解决方案**：
- 重新安装 Node.js
- 检查环境变量 PATH 是否包含 Node.js 路径
- 重启命令行工具

#### 2. Docker 未启动
```
Cannot connect to the Docker daemon
```
**解决方案**：
- 启动 Docker Desktop
- 确保 Docker 服务正在运行
- 检查 Docker 设置

#### 3. 端口被占用
```
Error: listen EADDRINUSE :::3001
```
**解决方案**：
```bash
# 查找占用端口的进程
netstat -ano | findstr :3001

# 结束进程（替换 PID）
taskkill /PID <PID> /F
```

#### 4. 数据库连接失败
```
MongoNetworkError: failed to connect to server
```
**解决方案**：
- 确保 MongoDB 容器正在运行
- 检查防火墙设置
- 验证连接字符串

#### 5. 微信小程序无法打开
**可能原因**：
- 缺少 `app.js` 和 `app.json` 文件
- AppID 配置错误
- 项目结构不完整

**解决方案**：
- 确保 `miniprogram` 目录包含必要文件
- 检查 `project.config.json` 中的 AppID
- 重新导入项目

### 日志查看

```bash
# Docker 服务日志
docker-compose logs -f [service_name]

# Node.js 应用日志
npm run logs

# 微信小程序调试
# 在微信开发者工具中查看控制台和网络面板
```

## 📚 下一步

环境配置完成后，建议：

1. **阅读开发文档**：
   - [API 文档](./API.md)
   - [开发指南](./DEVELOPMENT.md)
   - [部署指南](./DEPLOYMENT.md)

2. **运行测试**：
   ```bash
   npm test
   ```

3. **开始开发**：
   - 后端 API 开发
   - 微信小程序页面开发
   - 实时聊天功能测试

4. **配置生产环境**：
   - 参考 [待办事项清单](./TODO_LIST.md)
   - 配置 SSL 证书
   - 设置监控和日志

## 🆘 获取帮助

如果遇到问题：

1. 查看 [常见问题](#故障排除)
2. 检查项目日志
3. 参考官方文档：
   - [Node.js 文档](https://nodejs.org/docs/)
   - [Docker 文档](https://docs.docker.com/)
   - [微信小程序文档](https://developers.weixin.qq.com/miniprogram/dev/framework/)

---

**注意**：首次配置可能需要 10-30 分钟，请耐心等待依赖下载和服务启动。