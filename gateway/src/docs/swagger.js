const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const swaggerUi = require('swagger-ui-express');

function setupSwagger(app) {
  const candidatePaths = [
    path.resolve(__dirname, '../../docs/api/openapi.yaml'),
    path.resolve(__dirname, '../../../docs/api/openapi.yaml')
  ];

  const specPath = candidatePaths.find((p) => fs.existsSync(p));
  if (!specPath) {
    console.warn('[Swagger] openapi.yaml not found, skipping Swagger UI');
    return;
  }

  const openApiSpec = yaml.load(fs.readFileSync(specPath, 'utf8'));

  app.get('/api-docs.json', (req, res) => {
    res.json(openApiSpec);
  });

  app.use(
    '/api-docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, {
      explorer: true,
      customSiteTitle: 'Posyandu Terintegrasi API Docs'
    })
  );
  console.log(`[Swagger] Loaded OpenAPI spec from ${specPath}`);
}

module.exports = setupSwagger;
