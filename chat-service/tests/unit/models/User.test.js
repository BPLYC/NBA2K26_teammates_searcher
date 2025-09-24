/**
 * 用户模型单元测试
 */

const User = require('../../../src/models/User');
const bcrypt = require('bcryptjs');

describe('User Model', () => {
  describe('用户创建', () => {
    test('应该成功创建用户', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      
      expect(user.username).toBe(userData.username);
      expect(user.email).toBe(userData.email);
      expect(user.profile.nickname).toBe(userData.profile.nickname);
    });

    test('应该自动加密密码', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      expect(user.password).not.toBe(userData.password);
      expect(user.password.length).toBeGreaterThan(50);
    });

    test('应该设置默认值', async () => {
      const user = new User({
        username: 'testuser',
        email: 'test@example.com',
        password: 'password123'
      });
      
      expect(user.isActive).toBe(true);
      expect(user.isOnline).toBe(false);
      expect(user.profile.level).toBe(1);
      expect(user.stats.gamesPlayed).toBe(0);
    });

    test('用户名应该唯一', async () => {
      const userData = global.testUtils.createTestUser();
      
      const user1 = new User(userData);
      await user1.save();
      
      const user2 = new User(userData);
      await expect(user2.save()).rejects.toThrow();
    });

    test('邮箱应该唯一', async () => {
      const userData1 = global.testUtils.createTestUser();
      const userData2 = global.testUtils.createTestUser({
        username: 'testuser2'
      });
      
      const user1 = new User(userData1);
      await user1.save();
      
      const user2 = new User(userData2);
      await expect(user2.save()).rejects.toThrow();
    });
  });

  describe('密码验证', () => {
    test('应该正确验证密码', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      const isValid = await user.comparePassword('password123');
      expect(isValid).toBe(true);
    });

    test('应该拒绝错误密码', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      const isValid = await user.comparePassword('wrongpassword');
      expect(isValid).toBe(false);
    });
  });

  describe('用户方法', () => {
    test('应该生成正确的JWT Token', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      const token = user.generateToken();
      expect(typeof token).toBe('string');
      expect(token.split('.').length).toBe(3); // JWT格式
    });

    test('应该返回公开资料', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      const publicProfile = user.getPublicProfile();
      
      expect(publicProfile).toHaveProperty('_id');
      expect(publicProfile).toHaveProperty('username');
      expect(publicProfile).toHaveProperty('profile');
      expect(publicProfile).not.toHaveProperty('password');
      expect(publicProfile).not.toHaveProperty('email');
    });

    test('应该更新最后活跃时间', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      const oldLastActive = user.lastActive;
      await global.testUtils.sleep(10);
      
      await user.updateLastActive();
      expect(user.lastActive.getTime()).toBeGreaterThan(oldLastActive.getTime());
    });

    test('应该正确设置在线状态', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      expect(user.isOnline).toBe(false);
      
      await user.setOnlineStatus(true);
      expect(user.isOnline).toBe(true);
      
      await user.setOnlineStatus(false);
      expect(user.isOnline).toBe(false);
    });
  });

  describe('数据验证', () => {
    test('应该要求必填字段', async () => {
      const user = new User({});
      
      await expect(user.save()).rejects.toThrow();
    });

    test('应该验证邮箱格式', async () => {
      const userData = global.testUtils.createTestUser({
        email: 'invalid-email'
      });
      const user = new User(userData);
      
      await expect(user.save()).rejects.toThrow();
    });

    test('应该验证用户名长度', async () => {
      const userData = global.testUtils.createTestUser({
        username: 'ab' // 太短
      });
      const user = new User(userData);
      
      await expect(user.save()).rejects.toThrow();
    });

    test('应该验证密码长度', async () => {
      const userData = global.testUtils.createTestUser({
        password: '123' // 太短
      });
      const user = new User(userData);
      
      await expect(user.save()).rejects.toThrow();
    });
  });

  describe('查询方法', () => {
    test('应该根据用户名查找用户', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      const foundUser = await User.findByUsername(userData.username);
      expect(foundUser).toBeTruthy();
      expect(foundUser.username).toBe(userData.username);
    });

    test('应该根据邮箱查找用户', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      const foundUser = await User.findByEmail(userData.email);
      expect(foundUser).toBeTruthy();
      expect(foundUser.email).toBe(userData.email);
    });

    test('应该查找在线用户', async () => {
      const userData1 = global.testUtils.createTestUser();
      const userData2 = global.testUtils.createTestUser({
        username: 'testuser2',
        email: 'test2@example.com'
      });
      
      const user1 = new User(userData1);
      const user2 = new User(userData2);
      
      await user1.save();
      await user2.save();
      
      await user1.setOnlineStatus(true);
      
      const onlineUsers = await User.findOnlineUsers();
      expect(onlineUsers.length).toBe(1);
      expect(onlineUsers[0]._id.toString()).toBe(user1._id.toString());
    });
  });

  describe('统计信息', () => {
    test('应该更新游戏统计', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      expect(user.stats.gamesPlayed).toBe(0);
      expect(user.stats.wins).toBe(0);
      
      await user.updateGameStats(true); // 胜利
      expect(user.stats.gamesPlayed).toBe(1);
      expect(user.stats.wins).toBe(1);
      
      await user.updateGameStats(false); // 失败
      expect(user.stats.gamesPlayed).toBe(2);
      expect(user.stats.wins).toBe(1);
      expect(user.stats.losses).toBe(1);
    });

    test('应该计算胜率', async () => {
      const userData = global.testUtils.createTestUser();
      const user = new User(userData);
      await user.save();
      
      expect(user.getWinRate()).toBe(0);
      
      await user.updateGameStats(true);
      await user.updateGameStats(true);
      await user.updateGameStats(false);
      
      expect(user.getWinRate()).toBe(66.67);
    });
  });
});