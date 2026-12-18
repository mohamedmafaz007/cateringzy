import { Logger, RequestMethod, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as compression from 'compression';
import * as express from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.port') || 3000;
  const apiPrefix = configService.get<string>('app.apiPrefix') || 'api/v1';
  const corsOrigins = configService.get<string[]>('app.corsOrigins') || [];
  const nodeEnv = configService.get<string>('app.nodeEnv') || 'development';
  const trustProxy = configService.get<string>('app.trustProxy') || 'false';

  const expressApp = app.getHttpAdapter().getInstance();
  if (trustProxy === 'true') {
    expressApp.set('trust proxy', 1);
  } else if (/^\d+$/.test(trustProxy) && parseInt(trustProxy, 10) > 0) {
    expressApp.set('trust proxy', parseInt(trustProxy, 10));
  } else {
    expressApp.set('trust proxy', false);
  }

  // Raw bytes body parser for Meta X-Hub-Signature-256 verification before JSON parsing (1 MB limit)
  app.use('/webhook/whatsapp', express.raw({ type: '*/*', limit: '1mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use(
    helmet({
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use(compression());

  app.enableCors({
    origin: nodeEnv === 'development' ? true : corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  app.setGlobalPrefix(apiPrefix, {
    exclude: [
      { path: 'webhook/whatsapp', method: RequestMethod.GET },
      { path: 'webhook/whatsapp', method: RequestMethod.POST },
      { path: 'privacy-policy', method: RequestMethod.GET },
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  if (nodeEnv !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Cateringzy API')
      .setDescription(
        'Production REST API for Cateringzy — Catering Workforce Marketplace connecting Catering Owners and Catering Workers',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  // Listen on dual-stack all interfaces so both IPv4 (127.0.0.1 / 10.0.2.2) and IPv6 (::1 / localhost) connect immediately
  await app.listen(port);
  logger.log(`Cateringzy API running on http://localhost:${port}/${apiPrefix}`);
  logger.log(`Swagger Docs available at http://localhost:${port}/api/docs`);
}

bootstrap();
