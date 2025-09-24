# NBA2K队友搜索器 - 开发指南

## 概述

本文档为NBA2K队友搜索器项目的开发指南，包含开发环境配置、代码规范、开发流程和最佳实践。

## 开发环境配置

### 系统要求

- **Node.js**: 18.x 或更高版本
- **npm**: 8.x 或更高版本
- **Git**: 2.x 或更高版本
- **Docker**: 20.x 或更高版本（可选）
- **MongoDB**: 5.0 或更高版本
- **Redis**: 6.x 或更高版本

### 环境安装

#### 1. 安装Node.js

```bash
# 使用nvm安装（推荐）
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
nvm install 18
nvm use 18

# 或直接下载安装
# https://nodejs.org/
```

#### 2. 克隆项目

```bash
git clone https://github.com/your-org/nba2k-teammates-searcher.git
cd nba2k-teammates-searcher
```

#### 3. 安装依赖

```bash
# 安装根目录依赖
npm install

# 安装各服务依赖
cd chat-service && npm install && cd ..
cd user-service && npm install && cd ..
cd matching-service && npm install && cd ..
cd miniprogram && npm install && cd ..
```

#### 4. 环境配置

```bash
# 复制环境变量文件
cp .env.example .env
cp chat-service/.env.example chat-service/.env
cp user-service/.env.example user-service/.env
cp matching-service/.env.example matching-service/.env

# 编辑环境变量
nano .env
```

#### 5. 数据库配置

##### MongoDB

```bash
# 使用Docker启动MongoDB
docker run -d \
  --name nba2k-mongodb \
  -p 27017:27017 \
  -e MONGO_INITDB_ROOT_USERNAME=admin \
  -e MONGO_INITDB_ROOT_PASSWORD=password \
  mongo:5.0

# 或使用本地安装
# Ubuntu/Debian
sudo apt-get install -y mongodb

# macOS
brew install mongodb-community
```

##### Redis

```bash
# 使用Docker启动Redis
docker run -d \
  --name nba2k-redis \
  -p 6379:6379 \
  redis:6-alpine

# 或使用本地安装
# Ubuntu/Debian
sudo apt-get install -y redis-server

# macOS
brew install redis
```

### 开发工具配置

#### 1. VS Code配置

推荐安装以下扩展：

```json
{
  "recommendations": [
    "ms-vscode.vscode-eslint",
    "esbenp.prettier-vscode",
    "bradlc.vscode-tailwindcss",
    "ms-vscode.vscode-json",
    "redhat.vscode-yaml",
    "ms-vscode.vscode-typescript-next",
    "formulahendry.auto-rename-tag",
    "christian-kohler.path-intellisense"
  ]
}
```

#### 2. ESLint配置

```javascript
// .eslintrc.js
module.exports = {
  env: {
    node: true,
    es2021: true,
    jest: true
  },
  extends: [
    'eslint:recommended',
    'plugin:node/recommended',
    'prettier'
  ],
  parserOptions: {
    ecmaVersion: 12,
    sourceType: 'module'
  },
  rules: {
    'no-console': 'warn',
    'no-unused-vars': 'error',
    'prefer-const': 'error',
    'no-var': 'error'
  }
};
```

#### 3. Prettier配置

```json
{
  "semi": true,
  "trailingComma": "es5",
  "singleQuote": true,
  "printWidth": 80,
  "tabWidth": 2,
  "useTabs": false
}
```

## 项目结构

```
nba2k-teammates-searcher/
├── chat-service/           # 聊天服务
│   ├── src/
│   │   ├── controllers/    # 控制器
│   │   ├── models/        # 数据模型
│   │   ├── routes/        # 路由定义
│   │   ├── services/      # 业务逻辑
│   │   ├── middleware/    # 中间件
│   │   ├── utils/         # 工具函数
│   │   └── config/        # 配置文件
│   ├── tests/             # 测试文件
│   └── package.json
├── user-service/          # 用户服务
├── matching-service/      # 匹配服务
├── miniprogram/          # 微信小程序
├── deployment/           # 部署配置
├── docs/                # 项目文档
└── package.json         # 根配置文件
```

## 代码规范

### 1. 命名规范

#### 文件命名

```bash
# 文件名使用kebab-case
user-controller.js
message-service.js
room-model.js

# 测试文件添加.test后缀
user-controller.test.js
message-service.test.js
```

#### 变量命名

```javascript
// 使用camelCase
const userName = 'player123';
const roomMembers = [];
const isRoomFull = false;

// 常量使用UPPER_SNAKE_CASE
const MAX_ROOM_MEMBERS = 5;
const DEFAULT_TIMEOUT = 30000;
const API_BASE_URL = 'https://api.example.com';
```

#### 函数命名

```javascript
// 动词开头，描述功能
function createRoom(roomData) {}
function validateUser(userData) {}
function sendMessage(messageData) {}

// 布尔值返回函数使用is/has/can开头
function isRoomFull(room) {}
function hasPermission(user, action) {}
function canJoinRoom(user, room) {}
```

#### 类命名

```javascript
// 使用PascalCase
class UserController {}
class MessageService {}
class RoomModel {}
```

### 2. 代码结构

#### 控制器结构

```javascript
// controllers/room-controller.js
const RoomService = require('../services/room-service');
const { validationResult } = require('express-validator');
const { AppError } = require('../utils/errors');

class RoomController {
  /**
   * 创建房间
   * @param {Object} req - 请求对象
   * @param {Object} res - 响应对象
   * @param {Function} next - 下一个中间件
   */
  async createRoom(req, res, next) {
    try {
      // 1. 验证输入
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new AppError('输入验证失败', 400, errors.array());
      }

      // 2. 调用服务层
      const room = await RoomService.createRoom(req.body, req.user.id);

      // 3. 返回结果
      res.status(201).json({
        success: true,
        data: room,
        message: '房间创建成功'
      });
    } catch (error) {
      next(error);
    }
  }

  async getRooms(req, res, next) {
    try {
      const { page = 1, limit = 20, ...filters } = req.query;
      const result = await RoomService.getRooms(filters, { page, limit });

      res.json({
        success: true,
        data: result
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new RoomController();
```

## 开发流程

### 1. Git工作流

#### 分支策略

```bash
# 主分支
main          # 生产环境代码
develop       # 开发环境代码

# 功能分支
feature/room-management
feature/user-authentication
feature/message-system

# 修复分支
hotfix/critical-bug-fix
bugfix/minor-issue-fix

# 发布分支
release/v1.0.0
```

#### 提交规范

```bash
# 提交格式
<type>(<scope>): <subject>

<body>

<footer>

# 类型说明
feat:     新功能
fix:      修复bug
docs:     文档更新
style:    代码格式调整
refactor: 代码重构
test:     测试相关
chore:    构建过程或辅助工具的变动

# 示例
feat(room): 添加房间创建功能

- 实现房间创建API
- 添加房间数据验证
- 完善错误处理

Closes #123
```

### 2. 开发步骤

#### 新功能开发

```bash
# 1. 创建功能分支
git checkout develop
git pull origin develop
git checkout -b feature/new-feature

# 2. 开发功能
# - 编写测试
# - 实现功能
# - 更新文档

# 3. 运行测试
npm test
npm run lint

# 4. 提交代码
git add .
git commit -m "feat: 添加新功能"

# 5. 推送分支
git push origin feature/new-feature

# 6. 创建Pull Request
# 在GitHub/GitLab上创建PR到develop分支
```

## 测试规范

### 1. 测试结构

```
tests/
├── unit/                 # 单元测试
│   ├── controllers/
│   ├── services/
│   ├── models/
│   └── utils/
├── integration/          # 集成测试
│   ├── auth.test.js
│   ├── rooms.test.js
│   └── messages.test.js
├── e2e/                 # 端到端测试
└── setup.js             # 测试配置
```

### 2. 单元测试示例

```javascript
// tests/unit/services/room-service.test.js
const RoomService = require('../../../src/services/room-service');
const Room = require('../../../src/models/room-model');
const User = require('../../../src/models/user-model');
const { AppError } = require('../../../src/utils/errors');

jest.mock('../../../src/models/room-model');
jest.mock('../../../src/models/user-model');

describe('RoomService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createRoom', () => {
    const mockUser = {
      _id: 'user123',
      username: 'testuser',
      profile: { nickname: '测试用户' }
    };

    const mockRoomData = {
      name: '测试房间',
      gameMode: 'Park',
      maxMembers: 5
    };

    it('应该成功创建房间', async () => {
      // Arrange
      User.findById.mockResolvedValue(mockUser);
      Room.findOne.mockResolvedValue(null);
      
      const mockRoom = {
        _id: 'room123',
        ...mockRoomData,
        owner: mockUser._id,
        save: jest.fn().mockResolvedValue(),
        populate: jest.fn().mockResolvedValue()
      };
      
      Room.mockImplementation(() => mockRoom);

      // Act
      const result = await RoomService.createRoom(mockRoomData, mockUser._id);

      // Assert
      expect(User.findById).toHaveBeenCalledWith(mockUser._id);
      expect(Room.findOne).toHaveBeenCalledWith({
        owner: mockUser._id,
        status: { $in: ['waiting', 'playing'] }
      });
      expect(mockRoom.save).toHaveBeenCalled();
      expect(result).toBe(mockRoom);
    });
  });
});
```

## 调试技巧

### 1. 本地调试

#### VS Code调试配置

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "启动聊天服务",
      "type": "node",
      "request": "launch",
      "program": "${workspaceFolder}/chat-service/src/server.js",
      "env": {
        "NODE_ENV": "development"
      },
      "console": "integratedTerminal",
      "restart": true,
      "runtimeExecutable": "nodemon"
    }
  ]
}
```

### 2. 数据库调试

```javascript
// MongoDB查询调试
mongoose.set('debug', true);

// 或者在特定查询中
const rooms = await Room.find(query).explain('executionStats');
console.log('查询执行统计:', rooms.executionStats);
```

## 性能优化

### 1. 数据库优化

```javascript
// 使用索引
roomSchema.index({ gameMode: 1, status: 1 });
roomSchema.index({ owner: 1, status: 1 });

// 使用聚合管道优化复杂查询
const pipeline = [
  { $match: { status: 'waiting' } },
  { $lookup: {
    from: 'users',
    localField: 'owner',
    foreignField: '_id',
    as: 'ownerInfo'
  }},
  { $project: {
    name: 1,
    gameMode: 1,
    currentMembers: 1,
    maxMembers: 1,
    'ownerInfo.username': 1,
    'ownerInfo.profile': 1
  }}
];

const rooms = await Room.aggregate(pipeline);
```

### 2. 缓存策略

```javascript
// Redis缓存
const redis = require('../config/redis');

class RoomService {
  async getRooms(filters, pagination) {
    const cacheKey = `rooms:${JSON.stringify(filters)}:${pagination.page}:${pagination.limit}`;
    
    // 尝试从缓存获取
    const cached = await redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }

    // 从数据库查询
    const result = await this._queryRooms(filters, pagination);
    
    // 缓存结果（5分钟）
    await redis.setex(cacheKey, 300, JSON.stringify(result));
    
    return result;
  }
}
```

## 常见问题

### 1. 依赖问题

```bash
# 清理node_modules
rm -rf node_modules package-lock.json
npm install

# 检查依赖版本冲突
npm ls
npm audit
```

### 2. 数据库连接问题

```javascript
// 检查MongoDB连接
mongoose.connection.on('connected', () => {
  console.log('MongoDB连接成功');
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB连接错误:', err);
});

mongoose.connection.on('disconnected', () => {
  console.log('MongoDB连接断开');
});
```

### 3. 端口占用问题

```bash
# 查找占用端口的进程
lsof -i :3000
netstat -tulpn | grep :3000

# 杀死进程
kill -9 <PID>
```

---

## 联系和支持

如有开发相关问题，请联系：
- 技术负责人: tech-lead@nba2k-teammates.com
- 开发团队: dev-team@nba2k-teammates.com
- 文档更新: docs@nba2k-teammates.com