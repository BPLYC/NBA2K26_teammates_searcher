const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'NBA2K 匹配服务 API',
      version: '1.0.0',
      description: 'NBA2K26组队小程序匹配服务API文档',
      contact: {
        name: 'NBA2K Team',
        email: 'support@nba2k.com'
      }
    },
    servers: [
      {
        url: process.env.API_BASE_URL || 'http://localhost:3003',
        description: '匹配服务API服务器'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    },
    security: [
      {
        bearerAuth: []
      }
    ]
  },
  apis: ['./src/routes/*.js', './src/models/*.js'], // 指定包含API文档的文件路径
};

const specs = swaggerJsdoc(options);

const swaggerSetup = (app) => {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs, {
    explorer: true,
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'NBA2K 匹配服务 API 文档'
  }));
  console.log('Swagger documentation available at /api-docs');
};

module.exports = swaggerSetup;