const axios = require('axios');
const crypto = require('crypto');
const logger = require('../utils/logger');
const { redis } = require('../config/redis');
const { WeChatAPIError } = require('../middleware/errorHandler');

class WeChatService {
  constructor() {
    this.appId = process.env.WECHAT_APP_ID;
    this.appSecret = process.env.WECHAT_APP_SECRET;
    this.baseURL = 'https://api.weixin.qq.com';
    
    if (!this.appId || !this.appSecret) {
      logger.error('微信小程序配置缺失: APP_ID 或 APP_SECRET 未设置');
    }
  }

  /**
   * 通过code获取用户openid和session_key
   * @param {string} code - 微信小程序登录code
   * @returns {Promise<Object>} - 包含openid和session_key的对象
   */
  async code2Session(code) {
    try {
      // 开发环境模拟微信登录
      if (process.env.NODE_ENV === 'development') {
        const mockOpenid = 'mock_openid_' + Date.now();
        const mockSessionKey = 'mock_session_key_' + Date.now();
        
        logger.info('开发环境模拟微信登录', { code: code.substring(0, 10) + '...', openid: mockOpenid });
        
        // 缓存session_key，用于后续数据解密
        await redis.set(
          `session_key:${mockOpenid}`,
          mockSessionKey,
          7 * 24 * 60 * 60 // 7天过期
        );
        
        return {
          openid: mockOpenid,
          sessionKey: mockSessionKey,
          unionid: null
        };
      }
      
      const url = `${this.baseURL}/sns/jscode2session`;
      const params = {
        appid: this.appId,
        secret: this.appSecret,
        js_code: code,
        grant_type: 'authorization_code'
      };

      logger.info('调用微信code2session接口', { code: code.substring(0, 10) + '...' });

      const response = await axios.get(url, { params });
      const data = response.data;

      if (data.errcode) {
        logger.error('微信code2session接口返回错误', data);
        throw new WeChatAPIError(`微信登录失败: ${data.errmsg}`, data);
      }

      // 缓存session_key，用于后续数据解密
      if (data.session_key && data.openid) {
        await redis.set(
          `session_key:${data.openid}`,
          data.session_key,
          7 * 24 * 60 * 60 // 7天过期
        );
      }

      logger.info('微信code2session成功', { openid: data.openid });

      return {
        openid: data.openid,
        sessionKey: data.session_key,
        unionid: data.unionid
      };
    } catch (error) {
      if (error instanceof WeChatAPIError) {
        throw error;
      }
      
      logger.error('调用微信code2session接口失败', error);
      throw new WeChatAPIError('微信服务异常，请稍后重试');
    }
  }

  /**
   * 解密微信小程序数据
   * @param {string} encryptedData - 加密数据
   * @param {string} iv - 初始向量
   * @param {string} sessionKey - 会话密钥
   * @returns {Object} - 解密后的数据
   */
  decryptData(encryptedData, iv, sessionKey) {
    try {
      const sessionKeyBuffer = Buffer.from(sessionKey, 'base64');
      const encryptedDataBuffer = Buffer.from(encryptedData, 'base64');
      const ivBuffer = Buffer.from(iv, 'base64');

      const decipher = crypto.createDecipheriv('aes-128-cbc', sessionKeyBuffer, ivBuffer);
      decipher.setAutoPadding(true);

      let decrypted = decipher.update(encryptedDataBuffer, null, 'utf8');
      decrypted += decipher.final('utf8');

      const decryptedData = JSON.parse(decrypted);

      // 验证数据完整性
      if (decryptedData.watermark.appid !== this.appId) {
        throw new Error('数据完整性验证失败');
      }

      return decryptedData;
    } catch (error) {
      logger.error('解密微信数据失败', error);
      throw new WeChatAPIError('数据解密失败');
    }
  }

  /**
   * 获取用户手机号
   * @param {string} code - 获取手机号的code
   * @returns {Promise<Object>} - 包含手机号信息的对象
   */
  async getPhoneNumber(code) {
    try {
      const accessToken = await this.getAccessToken();
      const url = `${this.baseURL}/wxa/business/getuserphonenumber?access_token=${accessToken}`;

      const response = await axios.post(url, { code });
      const data = response.data;

      if (data.errcode !== 0) {
        logger.error('获取用户手机号失败', data);
        throw new WeChatAPIError(`获取手机号失败: ${data.errmsg}`, data);
      }

      return {
        phoneNumber: data.phone_info.phoneNumber,
        purePhoneNumber: data.phone_info.purePhoneNumber,
        countryCode: data.phone_info.countryCode
      };
    } catch (error) {
      if (error instanceof WeChatAPIError) {
        throw error;
      }
      
      logger.error('获取用户手机号异常', error);
      throw new WeChatAPIError('获取手机号服务异常');
    }
  }

  /**
   * 获取小程序全局唯一后台接口调用凭据
   * @returns {Promise<string>} - access_token
   */
  async getAccessToken() {
    try {
      // 先从缓存获取
      const cachedToken = await redis.get('wechat_access_token');
      if (cachedToken) {
        return cachedToken;
      }

      const url = `${this.baseURL}/cgi-bin/token`;
      const params = {
        grant_type: 'client_credential',
        appid: this.appId,
        secret: this.appSecret
      };

      const response = await axios.get(url, { params });
      const data = response.data;

      if (data.errcode) {
        logger.error('获取微信access_token失败', data);
        throw new WeChatAPIError(`获取访问令牌失败: ${data.errmsg}`, data);
      }

      // 缓存access_token，提前5分钟过期
      const expiresIn = (data.expires_in - 300) || 7200;
      await redis.set('wechat_access_token', data.access_token, expiresIn);

      logger.info('获取微信access_token成功');
      return data.access_token;
    } catch (error) {
      if (error instanceof WeChatAPIError) {
        throw error;
      }
      
      logger.error('获取微信access_token异常', error);
      throw new WeChatAPIError('获取访问令牌服务异常');
    }
  }

  /**
   * 发送订阅消息
   * @param {string} openid - 用户openid
   * @param {string} templateId - 模板ID
   * @param {Object} data - 消息数据
   * @param {string} page - 跳转页面
   * @returns {Promise<boolean>} - 发送结果
   */
  async sendSubscribeMessage(openid, templateId, data, page = '') {
    try {
      const accessToken = await this.getAccessToken();
      const url = `${this.baseURL}/cgi-bin/message/subscribe/send?access_token=${accessToken}`;

      const payload = {
        touser: openid,
        template_id: templateId,
        page,
        data,
        miniprogram_state: process.env.NODE_ENV === 'production' ? 'formal' : 'trial'
      };

      const response = await axios.post(url, payload);
      const result = response.data;

      if (result.errcode !== 0) {
        logger.error('发送订阅消息失败', { openid, templateId, error: result });
        return false;
      }

      logger.info('发送订阅消息成功', { openid, templateId });
      return true;
    } catch (error) {
      logger.error('发送订阅消息异常', error);
      return false;
    }
  }

  /**
   * 生成小程序码
   * @param {string} scene - 场景值
   * @param {string} page - 页面路径
   * @param {number} width - 二维码宽度
   * @returns {Promise<Buffer>} - 二维码图片数据
   */
  async generateQRCode(scene, page = 'pages/index/index', width = 430) {
    try {
      const accessToken = await this.getAccessToken();
      const url = `${this.baseURL}/wxa/getwxacodeunlimit?access_token=${accessToken}`;

      const payload = {
        scene,
        page,
        width,
        auto_color: false,
        line_color: { r: 0, g: 0, b: 0 },
        is_hyaline: false
      };

      const response = await axios.post(url, payload, {
        responseType: 'arraybuffer'
      });

      // 检查是否返回错误信息
      const contentType = response.headers['content-type'];
      if (contentType && contentType.includes('application/json')) {
        const errorData = JSON.parse(response.data.toString());
        logger.error('生成小程序码失败', errorData);
        throw new WeChatAPIError(`生成小程序码失败: ${errorData.errmsg}`, errorData);
      }

      logger.info('生成小程序码成功', { scene, page });
      return Buffer.from(response.data);
    } catch (error) {
      if (error instanceof WeChatAPIError) {
        throw error;
      }
      
      logger.error('生成小程序码异常', error);
      throw new WeChatAPIError('生成小程序码服务异常');
    }
  }

  /**
   * 检查文本内容是否违规
   * @param {string} content - 待检查的文本内容
   * @returns {Promise<Object>} - 检查结果
   */
  async checkContent(content) {
    try {
      const accessToken = await this.getAccessToken();
      const url = `${this.baseURL}/wxa/msg_sec_check?access_token=${accessToken}`;

      const response = await axios.post(url, {
        content,
        version: 2,
        scene: 1,
        openid: 'test_openid'
      });

      const data = response.data;

      if (data.errcode !== 0) {
        logger.error('内容安全检查失败', data);
        return { safe: false, reason: data.errmsg };
      }

      const result = data.result;
      return {
        safe: result.suggest === 'pass',
        suggest: result.suggest,
        label: result.label,
        reason: result.suggest !== 'pass' ? '内容包含敏感信息' : null
      };
    } catch (error) {
      logger.error('内容安全检查异常', error);
      // 检查失败时默认通过，避免影响正常功能
      return { safe: true, reason: null };
    }
  }

  /**
   * 获取用户session_key
   * @param {string} openid - 用户openid
   * @returns {Promise<string|null>} - session_key
   */
  async getSessionKey(openid) {
    try {
      return await redis.get(`session_key:${openid}`);
    } catch (error) {
      logger.error('获取session_key失败', error);
      return null;
    }
  }

  /**
   * 清除用户session_key
   * @param {string} openid - 用户openid
   */
  async clearSessionKey(openid) {
    try {
      await redis.del(`session_key:${openid}`);
    } catch (error) {
      logger.error('清除session_key失败', error);
    }
  }
}

module.exports = new WeChatService();