/**
 * 认证功能集成测试
 */

const request = require('supertest');
const app = require('../../src/app');
const User = require('../../src/models/User');

describe('认证接口', () => {
  describe('POST /api/auth/register', () => {
    test('应该成功注册新用户', async () => {
      const userData = {
        username: 'newuser',
        email: 'newuser@example.com',
        password: 'password123',
        profile: {
          nickname: '新用户',
          gameInfo: {
            platform: 'PS5',
            level: 75,
            position: 'SG'
          }
        }
      };

      const response = await request(app)
        .post('/api/auth/register')
        .send(userData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('user');
      expect(response.body.data).toHaveProperty('token');
      expect(response.body.data.user.username).toBe(userData.username);
      expect(response.body.data.user).not.toHaveProperty('password');
    });

    test('应该拒绝重复用户名', async () => {
      const userData = global.testUtils.createTestUser();
      
      // 先创建一个用户
      const user = new User(userData);
      await user.save();

      // 尝试用相同用户名注册
      const response = await request(app)
        .post('/api/auth/register')
        .send(userData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('用户名已存在');
    });

    test('应该验证必填字段', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toBeDefined();
    });

    test('应该验证邮箱格式', async () => {
      const userData = global.testUtils.createTestUser({
        email: 'invalid-email'
      });

      const response = await request(app)
        .post('/api/auth/register')
        .send(userData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toBeDefined();
    });

    test('应该验证密码强度', async () => {
      const userData = global.testUtils.createTestUser({
        password: '123'
      });

      const response = await request(app)
        .post('/api/auth/register')
        .send(userData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toBeDefined();
    });
  });

  describe('POST /api/auth/login', () => {
    let testUser;

    beforeEach(async () => {
      const userData = global.testUtils.createTestUser();
      testUser = new User(userData);
      await testUser.save();
    });

    test('应该成功登录', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: testUser.username,
          password: 'password123'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('user');
      expect(response.body.data).toHaveProperty('token');
      expect(response.body.data.user.username).toBe(testUser.username);
    });

    test('应该支持邮箱登录', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: testUser.email,
          password: 'password123'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.user.email).toBe(testUser.email);
    });

    test('应该拒绝错误密码', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: testUser.username,
          password: 'wrongpassword'
        })
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('密码错误');
    });

    test('应该拒绝不存在的用户', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: 'nonexistentuser',
          password: 'password123'
        })
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('用户不存在');
    });

    test('应该验证必填字段', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toBeDefined();
    });
  });

  describe('GET /api/auth/me', () => {
    let testUser;
    let authToken;

    beforeEach(async () => {
      const userData = global.testUtils.createTestUser();
      testUser = new User(userData);
      await testUser.save();
      authToken = testUser.generateToken();
    });

    test('应该返回当前用户信息', async () => {
      const response = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.user.username).toBe(testUser.username);
      expect(response.body.data.user).not.toHaveProperty('password');
    });

    test('应该拒绝无效Token', async () => {
      const response = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('无效的Token');
    });

    test('应该拒绝缺少Token', async () => {
      const response = await request(app)
        .get('/api/auth/me')
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('未提供认证Token');
    });
  });

  describe('POST /api/auth/refresh', () => {
    let testUser;
    let authToken;

    beforeEach(async () => {
      const userData = global.testUtils.createTestUser();
      testUser = new User(userData);
      await testUser.save();
      authToken = testUser.generateToken();
    });

    test('应该刷新Token', async () => {
      const response = await request(app)
        .post('/api/auth/refresh')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('token');
      expect(response.body.data.token).not.toBe(authToken);
    });

    test('应该拒绝无效Token', async () => {
      const response = await request(app)
        .post('/api/auth/refresh')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/auth/logout', () => {
    let testUser;
    let authToken;

    beforeEach(async () => {
      const userData = global.testUtils.createTestUser();
      testUser = new User(userData);
      await testUser.save();
      authToken = testUser.generateToken();
    });

    test('应该成功登出', async () => {
      const response = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('登出成功');
    });

    test('应该更新用户在线状态', async () => {
      await testUser.setOnlineStatus(true);
      expect(testUser.isOnline).toBe(true);

      await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const updatedUser = await User.findById(testUser._id);
      expect(updatedUser.isOnline).toBe(false);
    });
  });

  describe('密码重置', () => {
    let testUser;

    beforeEach(async () => {
      const userData = global.testUtils.createTestUser();
      testUser = new User(userData);
      await testUser.save();
    });

    test('应该发送重置密码邮件', async () => {
      const response = await request(app)
        .post('/api/auth/forgot-password')
        .send({
          email: testUser.email
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('重置密码邮件已发送');
    });

    test('应该拒绝不存在的邮箱', async () => {
      const response = await request(app)
        .post('/api/auth/forgot-password')
        .send({
          email: 'nonexistent@example.com'
        })
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('邮箱不存在');
    });
  });

  describe('速率限制', () => {
    test('应该限制登录尝试次数', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();

      // 连续多次错误登录
      for (let i = 0; i < 6; i++) {
        await request(app)
          .post('/api/auth/login')
          .send({
            username: user.username,
            password: 'wrongpassword'
          });
      }

      // 第6次应该被限制
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          username: user.username,
          password: 'wrongpassword'
        })
        .expect(429);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('请求过于频繁');
    });
  });
});